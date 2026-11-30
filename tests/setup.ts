import '@testing-library/jest-dom/vitest';
import crypto from 'crypto';

// Deterministic non-production test KEK exclusively for unit test execution
process.env.SAMARTH_MASTER_KEK_V1 =
  process.env.SAMARTH_MASTER_KEK_V1 || crypto.randomBytes(32).toString('base64');
process.env.SAMARTH_MASTER_KEK_ID = 'kek-v1';
