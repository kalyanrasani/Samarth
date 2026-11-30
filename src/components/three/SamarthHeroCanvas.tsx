'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useTheme } from '@/components/ui/Providers';

interface SamarthHeroCanvasProps {
  scrollProgress?: number; // 0..1 normalized scroll position
  accentBoost?: number; // 0..1 subtle hover interaction boost
  variant?: 'hero' | 'ambient';
}

const SPHERE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec2 uPointer;
  uniform float uVelocity;
  uniform float uScroll;

  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vDisplacement;

  // Compact smooth harmonic wave field (original procedural noise, no external texture dependency)
  float waveField(vec3 p, float t) {
    float n1 = sin(p.x * 1.9 + t * 0.85) * cos(p.y * 1.7 - t * 0.65) * sin(p.z * 2.1 + t * 0.55);
    float n2 = sin(p.x * 3.7 - t * 1.1 + p.z * 2.3) * cos(p.y * 3.3 + t * 0.9) * 0.42;
    float n3 = sin((p.x + p.y + p.z) * 5.2 + t * 1.4) * 0.14;
    return n1 + n2 + n3;
  }

  void main() {
    vec3 p = normalize(position);
    float baseWave = waveField(p, uTime);

    // Localized organic ripple triggered cleanly by cursor angle & movement speed
    vec3 pointerDir = normalize(vec3(uPointer.x * 1.35, -uPointer.y * 1.35, 0.85));
    float pointerAlign = max(0.0, dot(p, pointerDir));
    float pointerRipple = pow(pointerAlign, 3.0) * (0.18 + min(0.35, uVelocity * 0.45));

    float disp = baseWave * (0.24 + uScroll * 0.14) + pointerRipple;
    vDisplacement = disp;

    vec3 displaced = position + normal * disp;
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);

    gl_Position = projectionMatrix * mvPos;
  }
`;

const SPHERE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCoreColor;
  uniform vec3 uRimPrimary;
  uniform vec3 uRimSecondary;
  uniform float uTime;
  uniform float uDarkMode;

  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vDisplacement;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPos);

    float fresnel = pow(1.0 - max(0.0, dot(normal, viewDir)), 2.35);
    float crest = smoothstep(-0.25, 0.42, vDisplacement);

    vec3 iridescence = mix(uRimPrimary, uRimSecondary, 0.5 + 0.5 * sin(vDisplacement * 6.0 + uTime * 0.7));
    vec3 color = mix(uCoreColor, iridescence, fresnel * 0.92);
    color += uRimSecondary * crest * (uDarkMode > 0.5 ? 0.24 : 0.14);

    // Subtle crisp contour highlight
    float spec = pow(max(0.0, dot(normal, normalize(vec3(0.4, 0.7, 0.8)))), 22.0);
    color += vec3(0.92, 0.95, 1.0) * spec * (uDarkMode > 0.5 ? 0.35 : 0.55);

    float alpha = mix(uDarkMode > 0.5 ? 0.78 : 0.55, 0.98, fresnel);
    gl_FragColor = vec4(color, alpha);
  }
`;

const PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uScroll;
  uniform float uPixelRatio;

  attribute float aScale;
  attribute float aPhase;

  varying float vAlpha;

  void main() {
    vec3 pos = position;
    pos.y += sin(uTime * 0.45 + aPhase) * 0.18;
    pos.x += cos(uTime * 0.32 + aPhase * 1.3) * 0.14;

    // Subtle spatial breathing expansion as scroll deepens
    pos.xy *= 1.0 + uScroll * 0.22;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = aScale * uPixelRatio * (46.0 / max(1.0, -mvPos.z));
    vAlpha = smoothstep(26.0, 4.0, -mvPos.z);
  }
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uParticleColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float glow = pow(1.0 - dist * 2.0, 2.2);
    gl_FragColor = vec4(uParticleColor, glow * vAlpha * 0.72);
  }
`;

export default function SamarthHeroCanvas({
  scrollProgress = 0,
  accentBoost = 0,
  variant = 'hero',
}: SamarthHeroCanvasProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const { theme } = useTheme();

  const scrollRef = useRef(scrollProgress);
  const boostRef = useRef(accentBoost);
  const themeRef = useRef(theme);
  const ambientRef = useRef(variant === 'ambient');

  useEffect(() => {
    ambientRef.current = variant === 'ambient';
  }, [variant]);

  useEffect(() => {
    scrollRef.current = scrollProgress;
  }, [scrollProgress]);

  useEffect(() => {
    boostRef.current = accentBoost;
  }, [accentBoost]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || typeof window === 'undefined') return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return; // Fallback gracefully to pure CSS backdrop if WebGL unavailable
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);

    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / Math.max(height, 1), 0.1, 100);
    camera.position.set(0, 0, 12.2);

    const rootGroup = new THREE.Group();
    // Position sculpture cleanly right-of-center on desktop so editorial left typography breathes cleanly
    rootGroup.position.set(width >= 900 ? 2.1 : 0.2, width >= 900 ? -0.1 : -0.6, 0);
    scene.add(rootGroup);

    // 1. Sculptural Liquid Shader Core
    const sphereGeo = new THREE.IcosahedronGeometry(2.55, 36);
    const sphereUniforms = {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uVelocity: { value: 0 },
      uScroll: { value: 0 },
      uCoreColor: { value: new THREE.Color('#0d1220') },
      uRimPrimary: { value: new THREE.Color('#6366f1') },
      uRimSecondary: { value: new THREE.Color('#38bdf8') },
      uDarkMode: { value: 1.0 },
    };

    const sphereMat = new THREE.ShaderMaterial({
      vertexShader: SPHERE_VERTEX_SHADER,
      fragmentShader: SPHERE_FRAGMENT_SHADER,
      uniforms: sphereUniforms,
      transparent: true,
      depthWrite: true,
    });

    const coreMesh = new THREE.Mesh(sphereGeo, sphereMat);
    rootGroup.add(coreMesh);

    // 2. Hairline Architectural Orbit Ellipses
    const ringGeoA = new THREE.TorusGeometry(3.85, 0.011, 10, 180);
    const ringMatA = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#818cf8'),
      transparent: true,
      opacity: 0.34,
    });
    const ringA = new THREE.Mesh(ringGeoA, ringMatA);
    ringA.rotation.set(Math.PI * 0.38, Math.PI * 0.14, 0);
    rootGroup.add(ringA);

    const ringGeoB = new THREE.TorusGeometry(4.65, 0.008, 10, 200);
    const ringMatB = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#38bdf8'),
      transparent: true,
      opacity: 0.22,
    });
    const ringB = new THREE.Mesh(ringGeoB, ringMatB);
    ringB.rotation.set(-Math.PI * 0.28, -Math.PI * 0.25, 0.3);
    rootGroup.add(ringB);

    // 3. Spatial Particle Constellation
    const count = 1350;
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const r = 3.2 + Math.pow(((i * 7919) % 1000) / 1000, 0.7) * 9.5;
      const theta = ((i * 2654435761) % 3600) * (Math.PI / 1800);
      const phi = Math.acos(1 - 2 * (((i * 1597) % 1000) / 1000));

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.78;
      positions[i * 3 + 2] = r * Math.cos(phi);
      scales[i] = 0.75 + ((i * 97) % 10) * 0.22;
      phases[i] = ((i * 53) % 628) / 100;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    particleGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const particleUniforms = {
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uParticleColor: { value: new THREE.Color('#a5b4fc') },
    };

    const particleMat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: particleUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const particles = new THREE.Points(particleGeo, particleMat);
    rootGroup.add(particles);

    // Interactive pointer physics with smooth velocity damping
    let targetPtrX = 0;
    let targetPtrY = 0;
    let currentPtrX = 0;
    let currentPtrY = 0;
    let velocity = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      const ny = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
      const dx = nx - targetPtrX;
      const dy = ny - targetPtrY;
      velocity = Math.min(1.5, velocity + Math.hypot(dx, dy) * 2.2);
      targetPtrX = nx;
      targetPtrY = ny;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const startTime = performance.now();
    let frameId = 0;
    let smoothedScroll = 0;

    const syncThemePalette = () => {
      const isDark = themeRef.current === 'dark';
      sphereUniforms.uDarkMode.value = isDark ? 1.0 : 0.0;
      sphereUniforms.uCoreColor.value.set(isDark ? '#0c1120' : '#dde3f4');
      sphereUniforms.uRimPrimary.value.set(isDark ? '#6366f1' : '#3b49df');
      sphereUniforms.uRimSecondary.value.set(isDark ? '#38bdf8' : '#0284c7');
      ringMatA.color.set(isDark ? '#818cf8' : '#4353d8');
      ringMatA.opacity = isDark ? 0.34 : 0.28;
      ringMatB.color.set(isDark ? '#38bdf8' : '#0ea5e9');
      ringMatB.opacity = isDark ? 0.22 : 0.2;
      particleUniforms.uParticleColor.value.set(isDark ? '#a5b4fc' : '#4338ca');
      particleMat.blending = isDark ? THREE.AdditiveBlending : THREE.NormalBlending;
    };

    const renderFrame = (now: number) => {
      const elapsed = (now - startTime) * 0.001;
      syncThemePalette();

      currentPtrX += (targetPtrX - currentPtrX) * 0.05;
      currentPtrY += (targetPtrY - currentPtrY) * 0.05;
      velocity *= 0.93;
      smoothedScroll += (scrollRef.current - smoothedScroll) * 0.06;

      sphereUniforms.uTime.value = elapsed;
      sphereUniforms.uPointer.value.set(currentPtrX, currentPtrY);
      sphereUniforms.uVelocity.value = velocity + boostRef.current * 0.55;
      sphereUniforms.uScroll.value = smoothedScroll;

      particleUniforms.uTime.value = elapsed;
      particleUniforms.uScroll.value = smoothedScroll;

      // Scroll-reactive camera & sculptural positioning
      const isWide = (container.clientWidth || window.innerWidth) >= 900;
      const baseX = isWide ? 2.15 - smoothedScroll * 3.4 : 0.15;
      const baseY = (isWide ? -0.08 : -0.55) + Math.sin(smoothedScroll * Math.PI) * 0.35;
      rootGroup.position.x = baseX + currentPtrX * 0.35;
      rootGroup.position.y = baseY - currentPtrY * 0.25;

      camera.position.z = 12.2 - smoothedScroll * 2.2;
      camera.position.x = currentPtrX * 0.45;
      camera.position.y = -currentPtrY * 0.32;
      camera.lookAt(rootGroup.position.x * 0.25, 0, 0);

      coreMesh.rotation.y = elapsed * 0.14 + smoothedScroll * 1.4;
      coreMesh.rotation.x = Math.sin(elapsed * 0.11) * 0.18 + currentPtrY * 0.22;

      ringA.rotation.z = elapsed * 0.18 + currentPtrX * 0.25;
      ringA.rotation.x = Math.PI * 0.38 + smoothedScroll * 0.55;
      ringB.rotation.z = -elapsed * 0.13;
      ringB.rotation.y = -Math.PI * 0.25 + smoothedScroll * 0.65;

      particles.rotation.y = elapsed * 0.03 + currentPtrX * 0.12;
      particles.rotation.x = currentPtrY * 0.08;

      renderer.render(scene, camera);

      if (!prefersReduced) {
        frameId = requestAnimationFrame(renderFrame);
      }
    };

    if (prefersReduced) {
      renderFrame(performance.now());
    } else {
      frameId = requestAnimationFrame(renderFrame);
    }

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('pointermove', handlePointerMove);
      resizeObserver.disconnect();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sphereGeo.dispose();
      sphereMat.dispose();
      ringGeoA.dispose();
      ringMatA.dispose();
      ringGeoB.dispose();
      ringMatB.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className={`no-print fixed inset-0 pointer-events-none z-0 overflow-hidden transition-opacity duration-500 ${
        variant === 'ambient' ? 'opacity-30' : 'opacity-100'
      }`}
    />
  );
}
