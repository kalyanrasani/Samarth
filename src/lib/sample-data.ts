import { ResumeData, JobDescription } from '@/types';

export const sampleResume: ResumeData = {
  personal: {
    fullName: "Alex Rivera",
    jobTitle: "Senior Full Stack & Frontend Engineer",
    email: "alex.rivera@example.com",
    phone: "+1 (555) 382-9912",
    location: "San Francisco, CA (Open to Remote)",
    website: "https://alexrivera.dev",
    linkedin: "https://linkedin.com/in/alexrivera-dev",
    github: "https://github.com/alexrivera-builds",
    photoUrl: "",
    showPhoto: false,
    photoShape: "circle",
  },
  summary: "Results-driven Senior Full Stack Engineer with 6+ years of experience engineering high-throughput web applications and interactive 3D web experiences using Next.js, React, TypeScript, and Node.js. Proven track record reducing page load times by 42% and driving 35% user engagement surges across cloud platforms.",
  skills: {
    technical: [
      "Next.js",
      "React",
      "TypeScript",
      "Node.js",
      "JavaScript (ES6+)",
      "Three.js / WebGL",
      "Tailwind CSS",
      "PostgreSQL",
      "RESTful APIs",
      "GraphQL",
      "HTML5 / CSS3",
      "State Management (Zustand, Redux)"
    ],
    tools: [
      "Docker",
      "Git & GitHub Actions",
      "AWS (S3, CloudFront, Lambda)",
      "Vercel",
      "Webpack / Turbopack",
      "Jest & React Testing Library",
      "Figma"
    ],
    soft: [
      "Cross-functional Leadership",
      "Technical Mentorship",
      "Agile / Scrum Sprint Planning",
      "Product-Driven Engineering",
      "System Architecture Communication"
    ],
    languages: [
      "English (Native)",
      "Spanish (Professional Working)"
    ]
  },
  experiences: [
    {
      id: "exp-1",
      company: "Apex Cloud Solutions",
      role: "Senior Full Stack Engineer",
      location: "San Francisco, CA",
      startDate: "2022-03",
      endDate: "Present",
      current: true,
      bullets: [
        "Architected core dashboard using Next.js App Router, TypeScript, and Tailwind CSS serving 120,000+ daily active users with sub-100ms render speeds.",
        "Integrated interactive 3D data visualization widgets with Three.js, increasing average user session duration by 28%.",
        "Refactored backend microservices in Node.js and PostgreSQL, trimming API response latency by 35% and database query bottlenecks.",
        "Mentored team of 5 junior and mid-level engineers, enforcing automated CI/CD GitHub Action pipelines and 90%+ code test coverage."
      ]
    },
    {
      id: "exp-2",
      company: "Vanguard Interactive Labs",
      role: "Frontend Engineer",
      location: "San Jose, CA",
      startDate: "2019-06",
      endDate: "2022-02",
      current: false,
      bullets: [
        "Built responsive client portals and landing pages using React, TypeScript, and CSS modules with 99.98% uptime.",
        "Engineered real-time collaboration canvas using WebSockets and Three.js rendering pipelines.",
        "Collaborated closely with UX designers to translate complex Figma prototypes into WCAG 2.1 AA accessible web components."
      ]
    }
  ],
  projects: [
    {
      id: "proj-1",
      name: "SpatialAnalytics 3D",
      description: "Open-source WebGL data exploration suite built for telemetry metrics and spatial mapping.",
      techStack: ["Next.js", "Three.js", "TypeScript", "Tailwind CSS"],
      link: "https://spatial-analytics-demo.io",
      bullets: [
        "Rendered 50,000+ interactive nodes at 60 FPS in browser with custom instanced meshes.",
        "Received 1,400+ GitHub stars and featured in Web Development Weekly."
      ]
    },
    {
      id: "proj-2",
      name: "PulseWorkflow Automation Suite",
      description: "Automated workflow assistant connecting structured document APIs to workplace ticketing systems.",
      techStack: ["React", "Node.js", "TypeScript", "PostgreSQL", "Docker"],
      link: "https://pulseworkflow-suite.dev",
      bullets: [
        "Automated 65% of repetitive support triage workflows with structured JSON classification pipelines.",
        "Reduced customer resolution turnaround from 4 hours to 12 minutes."
      ]
    }
  ],
  education: [
    {
      id: "edu-1",
      institution: "University of California, Berkeley",
      degree: "Bachelor of Science",
      field: "Computer Science",
      gradYear: "2019",
      gpa: "3.8 / 4.0"
    }
  ],
  certifications: [
    {
      id: "cert-1",
      name: "AWS Certified Solutions Architect – Associate",
      issuer: "Amazon Web Services",
      year: "2023"
    },
    {
      id: "cert-2",
      name: "Meta Certified Front-End Developer",
      issuer: "Meta",
      year: "2021"
    }
  ]
};

export const sampleJobDescription: JobDescription = {
  title: "Senior Full Stack & 3D Web Engineer",
  company: "HyperDimension Technologies",
  location: "San Francisco, CA / Hybrid / Remote",
  rawText: `About HyperDimension Technologies:
HyperDimension is pioneering next-generation spatial web apps, real-time interactive collaboration, and generative AI dashboards for Fortune 500 enterprises.

Role Overview:
We are looking for an experienced Senior Full Stack Engineer with strong proficiency in Next.js, React, TypeScript, Node.js, and interactive 3D graphics (Three.js / WebGL / WebGPU). You will spearhead customer-facing analytics dashboards, implement high-performance 3D rendering canvases, and bridge front-end interfaces with scalable cloud microservices.

Key Responsibilities:
- Design and scale responsive, accessible, high-performance web applications using Next.js (App Router), TypeScript, and Tailwind CSS.
- Build interactive 3D visualizations, spatial graphs, and interactive UI canvases using Three.js and WebGL.
- Design resilient REST and GraphQL APIs with Node.js, Express/Fastify, and PostgreSQL / Redis.
- Champion cloud infrastructure best practices on AWS (ECS, Lambda, S3, CloudFront) or Google Cloud Platform (GCP).
- Partner with product managers and UX designers to build intuitive user experiences with AI integrations.
- Optimize web core vitals (LCP, FID, CLS) and ensure 60fps rendering in GPU-accelerated client workflows.
- Write unit, integration, and E2E tests (Jest, Playwright, Cypress) and automate CI/CD deployments.

Required Qualifications:
- 5+ years of full-stack or frontend software engineering experience in modern JavaScript/TypeScript ecosystems.
- Deep expertise in Next.js, React, and modern state architecture.
- Demonstrated hands-on experience building interactive 3D or WebGL/Three.js interfaces.
- Strong backend experience with Node.js, RESTful APIs, and relational databases (PostgreSQL / MySQL).
- Solid understanding of Docker, CI/CD pipelines, and cloud platforms (AWS or GCP).
- Experience integrating structured AI classification workflows and API gateways into web applications.
- Excellent communication skills, initiative, and collaborative mindset.

Preferred Qualifications:
- Experience with WebSockets, real-time state synchronization, or WebRTC.
- Experience with Kubernetes or Serverless architectures.
- Open-source contributions or active technical leadership.`
};
