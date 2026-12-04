import { expect, type Page } from '@playwright/test';

export const AUTH_EMULATOR_HOST = 'http://127.0.0.1:9099';
export const FIRESTORE_EMULATOR_HOST = 'http://127.0.0.1:8080';

export function getEmulatorProjectId(): string {
  return process.env.VITE_FIREBASE_PROJECT_ID ?? 'projectflow-dev-68bf1';
}

interface OobCodesResponse {
  oobCodes?: Array<{
    email?: string;
    requestType?: string;
    oobCode?: string;
    oobLink?: string;
  }>;
}

/**
 * Clears all accounts in the local Firebase Auth Emulator and all documents
 * in the local Cloud Firestore Emulator so every E2E test starts isolated and deterministic.
 */
export async function resetEmulators(
  projectId: string = getEmulatorProjectId()
): Promise<void> {
  const encodedProject = encodeURIComponent(projectId);

  const [authRes, firestoreRes] = await Promise.all([
    fetch(
      `${AUTH_EMULATOR_HOST}/emulator/v1/projects/${encodedProject}/accounts`,
      { method: 'DELETE' }
    ),
    fetch(
      `${FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${encodedProject}/databases/(default)/documents`,
      { method: 'DELETE' }
    ),
  ]);

  if (!authRes.ok) {
    const body = await authRes.text();
    throw new Error(
      `Failed to clear Auth Emulator (${authRes.status}): ${body}`
    );
  }

  if (!firestoreRes.ok) {
    const body = await firestoreRes.text();
    throw new Error(
      `Failed to clear Firestore Emulator (${firestoreRes.status}): ${body}`
    );
  }
}

/**
 * Marks a user's email as verified in the Firebase Auth Emulator.
 * Strategy 1: Looks up the latest EMAIL_VERTIFICATION / VERIFY_EMAIL oobCode
 * emitted by the Auth Emulator and consumes its verification link/code.
 * Strategy 2 (Fallback): Uses the Auth Emulator admin accounts update endpoint
 * with `Authorization: Bearer owner` to set `emailVerified: true`.
 */
export async function verifyEmailInAuthEmulator(
  email: string,
  projectId: string = getEmulatorProjectId()
): Promise<void> {
  const encodedProject = encodeURIComponent(projectId);
  const normalizedEmail = email.trim().toLowerCase();

  // Check if an OOB verification code was generated during sign-up
  const oobRes = await fetch(
    `${AUTH_EMULATOR_HOST}/emulator/v1/projects/${encodedProject}/oobCodes`
  );

  if (oobRes.ok) {
    const data = (await oobRes.json()) as OobCodesResponse;
    const codes = data.oobCodes ?? [];
    const matching = [...codes]
      .reverse()
      .find(
        (entry) =>
          entry.email?.toLowerCase() === normalizedEmail &&
          typeof entry.oobCode === 'string'
      );

    if (matching?.oobLink) {
      const linkRes = await fetch(matching.oobLink);
      if (linkRes.ok) {
        return;
      }
    }

    if (matching?.oobCode) {
      const applyRes = await fetch(
        `${AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-api-key`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ oobCode: matching.oobCode }),
        }
      );
      if (applyRes.ok) {
        return;
      }
    }
  }

  // Fallback: query account by email via privileged Bearer owner token and set emailVerified = true
  const lookupRes = await fetch(
    `${AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/projects/${encodedProject}/accounts:lookup`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer owner',
      },
      body: JSON.stringify({ email: [email.trim()] }),
    }
  );

  if (!lookupRes.ok) {
    const errText = await lookupRes.text();
    throw new Error(
      `Failed to lookup user "${email}" in Auth Emulator (${lookupRes.status}): ${errText}`
    );
  }

  const lookupJson = (await lookupRes.json()) as {
    users?: Array<{ localId?: string }>;
  };
  const localId = lookupJson.users?.[0]?.localId;
  if (!localId) {
    throw new Error(`User "${email}" not found in Auth Emulator lookup.`);
  }

  const updateRes = await fetch(
    `${AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/projects/${encodedProject}/accounts:update`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer owner',
      },
      body: JSON.stringify({
        localId,
        emailVerified: true,
      }),
    }
  );

  if (!updateRes.ok) {
    const errText = await updateRes.text();
    throw new Error(
      `Failed to mark emailVerified for "${email}" (${updateRes.status}): ${errText}`
    );
  }
}

export interface TestUserCredentials {
  displayName: string;
  email: string;
  password: string;
}

/**
 * Registers a new user via the AuthPage UI, asserts that VerifyEmailPage blocks access,
 * verifies the email against the Auth Emulator REST API, and clicks
 * "Tôi đã xác thực (Kiểm tra lại)" to enter the authenticated application.
 */
export async function registerAndVerifyUserViaUI(
  page: Page,
  user: TestUserCredentials,
  options?: { initialPath?: string }
): Promise<void> {
  await page.goto(options?.initialPath ?? '/login');

  await page.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
  await page.getByLabel('Tên hiển thị').fill(user.displayName);
  await page.getByLabel('Địa chỉ Email').fill(user.email);
  await page.getByLabel('Mật khẩu').fill(user.password);
  await page.getByRole('button', { name: 'Tạo tài khoản mới' }).click();

  // Verify the Email Verification Gate blocks unverified account access
  await expect(
    page.getByRole('heading', { name: 'Xác thực địa chỉ Email của bạn' })
  ).toBeVisible();

  // Verify email in local Auth Emulator and pass the gate
  await verifyEmailInAuthEmulator(user.email);
  await page
    .getByRole('button', { name: 'Tôi đã xác thực (Kiểm tra lại)' })
    .click();

  await expect(
    page.getByRole('heading', { name: 'Xác thực địa chỉ Email của bạn' })
  ).toBeHidden();
}

/**
 * Signs in an already registered and verified user via the AuthPage UI.
 */
export async function signInVerifiedUserViaUI(
  page: Page,
  credentials: Pick<TestUserCredentials, 'email' | 'password'>,
  options?: { initialPath?: string }
): Promise<void> {
  await page.goto(options?.initialPath ?? '/login');

  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.getByLabel('Địa chỉ Email').fill(credentials.email);
  await page.getByLabel('Mật khẩu').fill(credentials.password);
  await page.getByRole('button', { name: 'Đăng nhập bằng Email' }).click();
}

export interface CreateProjectOptions {
  name: string;
  goal?: string;
  description?: string;
}

/**
 * Creates a new project from the Project Hub (`ProjectListPage`) and waits
 * for navigation to `/projects/:projectId`.
 */
export async function createProjectViaUI(
  page: Page,
  project: CreateProjectOptions
): Promise<string> {
  await expect(
    page.getByRole('heading', { name: 'Danh sách dự án' })
  ).toBeVisible();

  await page.getByRole('button', { name: 'Tạo dự án mới' }).click();

  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: 'Khởi tạo dự án mới' })
  ).toBeVisible();

  await dialog.getByLabel(/Tên dự án/).fill(project.name);

  if (project.goal) {
    await dialog.getByLabel('Mục tiêu trọng tâm').fill(project.goal);
  }

  if (project.description) {
    await dialog.getByLabel('Mô tả chi tiết').fill(project.description);
  }

  await dialog.getByRole('button', { name: 'Tạo dự án', exact: true }).click();

  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await expect(
    page.getByRole('heading', { name: project.name })
  ).toBeVisible();

  const match = /\/projects\/([^/?#]+)/.exec(page.url());
  if (!match?.[1]) {
    throw new Error(`Could not extract projectId from URL: ${page.url()}`);
  }
  return match[1];
}
