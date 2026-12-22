/**
 * ResiScore Firestore Security Rules — Dirty Dozen Adversarial Verification Spec
 * Documents the 12 adversarial payloads that must fail with PERMISSION_DENIED
 * against firestore.rules when executed under the Firebase Rules Unit Testing emulator.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  pillar: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  actor: {
    uid: string;
    email: string;
    email_verified: boolean;
  };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-Assigned Admin Escalation',
    pillar: 'Tiered Identity Logic',
    operation: 'create',
    path: '/admins/student-uid-1',
    actor: { uid: 'student-uid-1', email: 'student@med.edu.br', email_verified: true },
    payload: { email: 'student@med.edu.br', name: 'Student', createdAt: 'SERVER_TIME' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow Field Injection on User Profile',
    pillar: 'Validation Blueprints (Anti-Update-Gap)',
    operation: 'update',
    path: '/users/student-uid-1',
    actor: { uid: 'student-uid-1', email: 'student@med.edu.br', email_verified: true },
    payload: { role: 'admin', isAdmin: true, updatedAt: 'SERVER_TIME' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-User PII Read',
    pillar: 'PII Isolation',
    operation: 'get',
    path: '/users/student-uid-2',
    actor: { uid: 'student-uid-1', email: 'student@med.edu.br', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Non-Admin Creating Edital',
    pillar: 'Tiered Identity Logic',
    operation: 'create',
    path: '/editais/edital-fake-1',
    actor: { uid: 'student-uid-1', email: 'student@med.edu.br', email_verified: true },
    payload: { title: 'Fake Edital', status: 'published' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Draft Edital Scraping',
    pillar: 'Secure List Queries',
    operation: 'get',
    path: '/editais/edital-draft-1',
    actor: { uid: 'student-uid-1', email: 'student@med.edu.br', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Orphaned Analysis Creation',
    pillar: 'Global Consistency Invariant',
    operation: 'create',
    path: '/analyses/analysis-orphan-1',
    actor: { uid: 'student-uid-1', email: 'student@med.edu.br', email_verified: true },
    payload: { userId: 'student-uid-1', editalId: 'non-existent-edital', status: 'in_progress' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Identity Spoofing on Analysis',
    pillar: 'Validation Blueprints',
    operation: 'create',
    path: '/analyses/analysis-spoof-1',
    actor: { uid: 'student-uid-1', email: 'student@med.edu.br', email_verified: true },
    payload: { userId: 'student-uid-2', editalId: 'edital-pub-1', status: 'in_progress' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Backdated Client Timestamp Attack',
    pillar: 'Temporal Integrity',
    operation: 'create',
    path: '/analyses/analysis-time-1',
    actor: { uid: 'student-uid-1', email: 'student@med.edu.br', email_verified: true },
    payload: { userId: 'student-uid-1', editalId: 'edital-pub-1', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Terminal State Bypass on Completed Analysis',
    pillar: 'Terminal State Locking',
    operation: 'update',
    path: '/analyses/analysis-completed-1',
    actor: { uid: 'student-uid-1', email: 'student@med.edu.br', email_verified: true },
    payload: { totalScore: 100, updatedAt: 'SERVER_TIME' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Cross-Tenant Certificate Injection',
    pillar: 'Master Gate (Relational Sync)',
    operation: 'create',
    path: '/analyses/analysis-student-2/certificates/cert-1',
    actor: { uid: 'student-uid-1', email: 'student@med.edu.br', email_verified: true },
    payload: { userId: 'student-uid-1', analysisId: 'analysis-student-2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value Poisoning with Oversized Reasoning String',
    pillar: 'Path Variable & Boundary Hardening',
    operation: 'update',
    path: '/analyses/analysis-student-1/certificates/cert-1',
    actor: { uid: 'student-uid-1', email: 'student@med.edu.br', email_verified: true },
    payload: { reasoning: 'X'.repeat(5000), updatedAt: 'SERVER_TIME' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unverified Email Admin Spoofing',
    pillar: 'Email Verification Gate',
    operation: 'create',
    path: '/editais/edital-spoof-1',
    actor: { uid: 'attacker-uid', email: 'luannahpaula@gmail.com', email_verified: false },
    payload: { title: 'Spoofed Edital', status: 'published' },
    expected: 'PERMISSION_DENIED',
  },
];
