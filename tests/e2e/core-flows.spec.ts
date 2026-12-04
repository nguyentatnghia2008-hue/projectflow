import { expect, test } from '@playwright/test';
import {
  createProjectViaUI,
  registerAndVerifyUserViaUI,
  resetEmulators,
  verifyEmailInAuthEmulator,
} from './helpers';

test.describe('ProjectFlow V1.0 — Core E2E Flows against Firebase Emulators', () => {
  test.beforeEach(async () => {
    await resetEmulators();
  });

  test('Flow 1 — Auth, Email Verification Gate & Project Creation', async ({
    page,
  }) => {
    const owner = {
      displayName: 'Nguyễn Minh Quân',
      email: 'owner.flow1@projectflow.test',
      password: 'Password123!',
    };

    await page.goto('/login');

    // 1. Sign up with Email/Password
    await page.getByRole('button', { name: 'Đăng ký tài khoản' }).click();
    await page.getByLabel('Tên hiển thị').fill(owner.displayName);
    await page.getByLabel('Địa chỉ Email').fill(owner.email);
    await page.getByLabel('Mật khẩu').fill(owner.password);
    await page.getByRole('button', { name: 'Tạo tài khoản mới' }).click();

    // 2. Verify VerifyEmailPage blocks access until verified
    await expect(
      page.getByRole('heading', { name: 'Xác thực địa chỉ Email của bạn' })
    ).toBeVisible();
    await expect(page.getByText(owner.email)).toBeVisible();

    await page
      .getByRole('button', { name: 'Tôi đã xác thực (Kiểm tra lại)' })
      .click();
    await expect(
      page.getByText('Chưa ghi nhận trạng thái xác thực')
    ).toBeVisible();

    // 3. Mark email verified via Auth Emulator & click "Tôi đã xác thực (Kiểm tra lại)"
    await verifyEmailInAuthEmulator(owner.email);
    await page
      .getByRole('button', { name: 'Tôi đã xác thực (Kiểm tra lại)' })
      .click();

    // 4. Create a new project from Project Hub
    await expect(
      page.getByRole('heading', { name: 'Danh sách dự án' })
    ).toBeVisible();

    const projectName = 'Hệ thống Quản trị Doanh nghiệp V1';
    const projectId = await createProjectViaUI(page, {
      name: projectName,
      goal: 'Ra mắt bản MVP đúng tiến độ Q3',
      description: 'Không gian cộng tác phân quyền thời gian thực trên Firestore.',
    });

    // 5. Verify redirect to /projects/:id with Owner badge
    await expect(page).toHaveURL(new RegExp(`/projects/${projectId}$`));
    await expect(
      page.getByRole('heading', { name: projectName })
    ).toBeVisible();
    await expect(page.getByText('Vai trò: Chủ dự án')).toBeVisible();
  });

  test('Flow 2 — Task Lifecycle, Soft Delete/Restore & Comments', async ({
    page,
  }) => {
    const owner = {
      displayName: 'Trần Hoàng Long',
      email: 'owner.flow2@projectflow.test',
      password: 'Password123!',
    };

    await registerAndVerifyUserViaUI(page, owner);

    const projectName = 'Dự án Cổng Thanh Toán Số';
    await createProjectViaUI(page, {
      name: projectName,
      goal: 'Đảm bảo an toàn giao dịch 100%',
    });

    // Verify initial Overview KPI displays 0 active tasks
    await expect(
      page.getByText('Trên tổng số 0 công việc hoạt động')
    ).toBeVisible();

    // Navigate to Tasks tab and create a task
    await page.getByRole('button', { name: 'Công việc', exact: true }).click();
    await page
      .getByRole('button', { name: 'Tạo công việc', exact: true })
      .click();

    const createTaskDialog = page.getByRole('dialog');
    const taskTitle = 'Thiết kế luồng đối soát tự động';
    await createTaskDialog.getByLabel(/Tiêu đề công việc/).fill(taskTitle);
    await createTaskDialog
      .getByLabel('Mô tả công việc')
      .fill('Xây dựng worker kiểm tra giao dịch định kỳ.');
    await createTaskDialog
      .getByRole('button', { name: 'Tạo công việc', exact: true })
      .click();

    await expect(
      page.getByRole('button', { name: taskTitle })
    ).toBeVisible();

    // Switch back to Overview tab and verify KPI updates to 1 active task
    await page.getByRole('button', { name: 'Tổng quan', exact: true }).click();
    await expect(
      page.getByText('Trên tổng số 1 công việc hoạt động')
    ).toBeVisible();

    // Return to Tasks tab and open task detail modal
    await page.getByRole('button', { name: 'Công việc', exact: true }).click();
    await page.getByRole('button', { name: taskTitle }).click();

    const detailDialog = page.getByRole('dialog');
    await expect(
      detailDialog.getByRole('heading', { name: taskTitle })
    ).toBeVisible();

    // Add a comment inside the task detail modal
    const commentText = 'Đã hoàn tất tài liệu đặc tả kỹ thuật cho luồng này.';
    await detailDialog.getByLabel('Nội dung bình luận').fill(commentText);
    await detailDialog.getByRole('button', { name: 'Gửi bình luận' }).click();

    await expect(detailDialog.getByText(commentText)).toBeVisible();
    await expect(
      detailDialog.getByRole('heading', { name: 'Thảo luận & Bình luận (1)' })
    ).toBeVisible();

    // Soft Delete ("Lưu trữ") the task
    await detailDialog
      .getByRole('button', { name: 'Lưu trữ', exact: true })
      .click();
    await expect(
      detailDialog.getByText('Công việc này đang ở trạng thái')
    ).toBeVisible();
    await detailDialog
      .getByRole('button', { name: 'Đóng', exact: true })
      .click();

    // Task is hidden from the Active filter ("Đang hoạt động")
    await expect(
      page.getByRole('button', { name: taskTitle })
    ).toBeHidden();

    // Switch filter to "Đã lưu trữ" and verify the soft-deleted task appears
    await page
      .getByRole('group', { name: 'Trạng thái lưu trữ công việc' })
      .getByRole('button', { name: /Đã lưu trữ/ })
      .click();

    await expect(
      page.getByRole('button', { name: taskTitle })
    ).toBeVisible();

    // Open the archived task and Restore ("Khôi phục") it
    await page.getByRole('button', { name: taskTitle }).click();
    const restoreDialog = page.getByRole('dialog');
    await restoreDialog
    .getByRole('button', { name: 'Khôi phục', exact: true })
    .click();
    await expect(
    restoreDialog.getByRole('button', { name: 'Lưu trữ', exact: true }),
    ).toBeVisible();
    await restoreDialog
    .getByRole('button', { name: 'Đóng', exact: true })
    .click();
    await expect(restoreDialog).toBeHidden();

    // Switch back to "Đang hoạt động" filter and verify the task is restored
    await page
      .getByRole('group', { name: 'Trạng thái lưu trữ công việc' })
      .getByRole('button', { name: /Đang hoạt động/ })
      .click();

    await expect(
      page.getByRole('button', { name: taskTitle })
    ).toBeVisible();
  });

  test('Flow 3 — Capability URL Invite & RBAC Enforcement', async ({
    page,
    browser,
  }) => {
    const owner = {
      displayName: 'Lê Thu Hà (Owner)',
      email: 'owner.flow3@projectflow.test',
      password: 'Password123!',
    };

    await registerAndVerifyUserViaUI(page, owner);

    const projectName = 'Nền tảng Phân tích Dữ liệu RBAC';
    const projectId = await createProjectViaUI(page, {
      name: projectName,
      goal: 'Kiểm thử phân quyền Capability URL',
    });

    // Owner navigates to Thành viên tab and creates a Capability URL invite
    await page.getByRole('button', { name: 'Thành viên', exact: true }).click();
    await page
      .getByRole('button', { name: 'Tạo liên kết mời', exact: true })
      .click();

    const inviteModal = page.getByRole('dialog');
    await inviteModal
      .getByRole('button', { name: 'Tạo liên kết mời', exact: true })
      .click();

    await expect(
      inviteModal.getByRole('heading', {
        name: 'Đã tạo liên kết mời thành công',
      })
    ).toBeVisible();

    const inviteUrl = await inviteModal
      .getByLabel('Đường dẫn mời tham gia dự án')
      .inputValue();
    expect(inviteUrl).toContain(`/join/${projectId}/`);

    await inviteModal.getByRole('button', { name: 'Đóng', exact: true }).click();

    // Open a second isolated browser context and sign in as a second verified user
    const memberContext = await browser.newContext();
    const memberPage = await memberContext.newPage();

    try {
      const memberUser = {
        displayName: 'Phạm Quốc Bảo (Member)',
        email: 'member.flow3@projectflow.test',
        password: 'Password123!',
      };

      await registerAndVerifyUserViaUI(memberPage, memberUser);

      // Visit the Capability URL invite link and join as Member
      await memberPage.goto(inviteUrl);
      await expect(
        memberPage.getByRole('heading', { name: 'Lời mời tham gia dự án' })
      ).toBeVisible();
      await expect(memberPage.getByText(projectName)).toBeVisible();

      await memberPage
        .getByRole('button', { name: 'Xác nhận tham gia dự án' })
        .click();

      // Verify Member lands on the project workspace with "Vai trò: Thành viên"
      await expect(memberPage).toHaveURL(
        new RegExp(`/projects/${projectId}$`)
      );
      await expect(
        memberPage.getByRole('heading', { name: projectName })
      ).toBeVisible();
      await expect(
        memberPage.getByText('Vai trò: Thành viên')
      ).toBeVisible();

      // Verify RBAC in Thành viên tab: Member cannot change roles or create invites
      await memberPage
        .getByRole('button', { name: 'Thành viên', exact: true })
        .click();
      await expect(
        memberPage.getByRole('button', { name: 'Phân quyền & Chức danh' })
      ).toHaveCount(0);
      await expect(
        memberPage.getByText(
          'Chỉ Chủ dự án hoặc Quản lý mới có quyền tạo và quản lý các liên kết mời Capability URL.'
        )
      ).toBeVisible();

      // Verify RBAC in Cài đặt tab: Member sees read-only settings and NO Owner-only Danger Zone
      await memberPage
        .getByRole('button', { name: 'Cài đặt', exact: true })
        .click();
      await expect(memberPage.getByText('Chế độ chỉ đọc')).toBeVisible();
      await expect(
        memberPage.getByRole('heading', {
          name: 'Vùng nguy hiểm (Chỉ dành cho Chủ dự án)',
        })
      ).toHaveCount(0);
      await expect(
        memberPage.getByRole('button', { name: 'Xóa dự án' })
      ).toHaveCount(0);
    } finally {
      await memberContext.close();
    }
  });

  test('Flow 4 — Optimistic Concurrency (CONFLICT_REV)', async ({
    page,
    browser,
  }) => {
    const owner = {
      displayName: 'Đặng Tuấn Kiệt',
      email: 'owner.flow4@projectflow.test',
      password: 'Password123!',
    };

    await registerAndVerifyUserViaUI(page, owner);

    const projectName = 'Dự án Kiểm thử Đồng thời Rev';
    const projectId = await createProjectViaUI(page, {
      name: projectName,
    });

    // Create a task in Context A (page)
    await page.getByRole('button', { name: 'Công việc', exact: true }).click();
    await page
      .getByRole('button', { name: 'Tạo công việc', exact: true })
      .click();

    const initialTitle = 'Cấu hình quy tắc bảo mật Firestore V1';
    const createDialog = page.getByRole('dialog');
    await createDialog.getByLabel(/Tiêu đề công việc/).fill(initialTitle);
    await createDialog
      .getByRole('button', { name: 'Tạo công việc', exact: true })
      .click();

    await expect(
      page.getByRole('button', { name: initialTitle })
    ).toBeVisible();

    // Open a second page in the same authenticated browser context (Context B)
    const pageB = await page.context().newPage();
    await pageB.goto(`/projects/${projectId}/tasks`);
    await expect(
      pageB.getByRole('button', { name: initialTitle })
    ).toBeVisible();

    // Open the task edit modal in BOTH pages while the task is still at rev 1
    await page.getByRole('button', { name: initialTitle }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Chỉnh sửa' })
      .click();
    await expect(
      page.getByRole('dialog').getByText('Phiên bản dữ liệu hiện tại: rev 1')
    ).toBeVisible();

    await pageB.getByRole('button', { name: initialTitle }).click();
    await pageB
      .getByRole('dialog')
      .getByRole('button', { name: 'Chỉnh sửa' })
      .click();
    await expect(
      pageB.getByRole('dialog').getByText('Phiên bản dữ liệu hiện tại: rev 1')
    ).toBeVisible();

    // Context A updates and saves the task (advancing rev from 1 -> 2)
    const updatedTitleByA = 'Cấu hình quy tắc bảo mật Firestore V2 (Đã lưu)';
    const dialogA = page.getByRole('dialog');
    await dialogA.getByLabel(/Tiêu đề công việc/).fill(updatedTitleByA);
    await dialogA.getByRole('button', { name: 'Lưu thay đổi' }).click();
    await expect(dialogA).toBeHidden();

    // Context B attempts to save stale edits based on rev 1
    const staleTitleByB = 'Bản chỉnh sửa cũ từ Context B';
    const dialogB = pageB.getByRole('dialog');
    await dialogB.getByLabel(/Tiêu đề công việc/).fill(staleTitleByB);
    await dialogB.getByRole('button', { name: 'Lưu thay đổi' }).click();

    // Verify the Vietnamese CONFLICT_REV banner appears in Context B
    const conflictAlert = dialogB.getByRole('alert');
    await expect(conflictAlert).toBeVisible();
    await expect(
      conflictAlert.getByText('Xung đột phiên bản cập nhật (CONFLICT_REV)')
    ).toBeVisible();

    // Clicking "Tải lại bản mới nhất" refreshes the task cleanly to rev 2 and latest title
    await conflictAlert
      .getByRole('button', { name: 'Tải lại bản mới nhất' })
      .click();

    await expect(conflictAlert).toBeHidden();
    await expect(
      dialogB.getByText('Phiên bản dữ liệu hiện tại: rev 2')
    ).toBeVisible();
    await expect(dialogB.getByLabel(/Tiêu đề công việc/)).toHaveValue(
      updatedTitleByA
    );

    await pageB.close();
    // Ensure unused `browser` fixture reference is valid
    expect(browser.isConnected()).toBe(true);
  });
});
