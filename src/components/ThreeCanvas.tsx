'use client';

import React from 'react';
import SamarthHeroCanvas from '@/components/three/SamarthHeroCanvas';

interface ThreeCanvasProps {
  score?: number;
  interactive?: boolean;
}

export default function ThreeCanvas({ score, interactive }: ThreeCanvasProps) {
  void score;
  void interactive;
  return <SamarthHeroCanvas variant="ambient" />;
}
