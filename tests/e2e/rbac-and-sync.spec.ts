import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  const submitBtn = page.getByRole('button', { name: /Sign In to Workspace/i });
  await expect(submitBtn).toBeEnabled();
  await page.getByPlaceholder('name@holabusiness.io').fill(email);
  await page.getByPlaceholder('Enter password').fill(password);
  await submitBtn.click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

async function signInAdmin(page: Page) {
  await page.goto('/login');
  const submitBtn = page.getByRole('button', { name: /Sign In to Workspace/i });
  await expect(submitBtn).toBeEnabled();
  for (const email of ['ramu@holabusiness.in', 'ram@holabusiness.in']) {
    await page.getByPlaceholder('name@holabusiness.io').fill(email);
    await page.getByPlaceholder('Enter password').fill('admin123');
    await submitBtn.click();
    const ok = await page
      .waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 3000 })
      .then(() => true)
      .catch(() => false);
    if (ok) return;
  }
  throw new Error('Could not sign in as Main Admin');
}

test.describe('Multi-User RBAC, Live Convex Sync & Persistence', () => {
  test('Admin + Employee live sync, negative RBAC, instant revocation, and refresh persistence', async ({
    browser,
  }) => {
    const suffix = Date.now().toString().slice(-6);
    const empName = `E2E Emp ${suffix}`;
    const empEmail = `e2e.emp.${suffix}@holabusiness.in`;
    const projTitle = `E2E Secret ${suffix}`;

    const adminCtx = await browser.newContext();
    const empCtx = await browser.newContext();
    const adminPage = await adminCtx.newPage();
    const empPage = await empCtx.newPage();

    const pageErrors: string[] = [];
    adminPage.on('pageerror', (err) => pageErrors.push(`Admin: ${err.message}`));
    empPage.on('pageerror', (err) => pageErrors.push(`Employee: ${err.message}`));

    let createdProjectUrlPath = '';

    try {
      // 1. Admin signs in and checks all core routes for zero crashes
      await signInAdmin(adminPage);
      for (const route of ['/', '/tasks', '/contacts', '/drafts', '/team', '/audit']) {
        await adminPage.goto(route);
        await expect(adminPage.locator('body')).toBeVisible();
      }

      // 2. Admin creates a new Employee with NO projects assigned
      await adminPage.goto('/team');
      await adminPage.getByRole('button', { name: /Add Team Member/i }).click();
      await adminPage.getByPlaceholder('e.g. Alex Rivera').fill(empName);
      await adminPage.getByPlaceholder('alex@holabusiness.in').fill(empEmail);
      await adminPage.getByRole('button', { name: /Create Account/i }).click();
      await expect(adminPage.getByText(empEmail)).toBeVisible();

      // 3. Employee signs in (Browser B) and verifies empty project access
      await signIn(empPage, empEmail, 'employee123');
      await expect(empPage).toHaveURL('/');

      // 4. Admin creates a brand-new project WITHOUT assigning the Employee
      await adminPage.goto('/');
      await adminPage.getByRole('button', { name: /New Project/i }).click();
      await adminPage.getByPlaceholder('e.g. NovaPay Mobile Wallet').fill(projTitle);
      await adminPage.getByPlaceholder('e.g. NovaPay Inc.').fill('E2E Client');
      await adminPage.getByPlaceholder(/Describe the core project objectives/i).fill('E2E scope');
      await adminPage.getByRole('button', { name: /Create Project/i }).click();

      await adminPage.waitForURL(/\/projects\/proj-/);
      createdProjectUrlPath = new URL(adminPage.url()).pathname;

      // 5. NEGATIVE RBAC CHECK: Unassigned Employee MUST NOT see the new project
      await empPage.waitForTimeout(1000);
      await expect(empPage.getByText(projTitle)).toHaveCount(0);

      // Even if Employee navigates directly to the project URL, access must be denied!
      await empPage.goto(createdProjectUrlPath);
      await expect(empPage.getByText('Project Not Found or Access Denied')).toBeVisible();

      // 6. Admin assigns the project to the Employee in /team -> Employee sees it LIVE (no refresh!)
      await adminPage.goto('/team');
      const empRow = adminPage.locator('div', { hasText: empEmail }).filter({
        has: adminPage.getByRole('button', { name: /Edit Details/i }),
      }).last();
      await empRow.getByRole('button', { name: /Edit Details/i }).click();
      await adminPage.locator('label', { hasText: projTitle }).click();
      await adminPage.getByRole('button', { name: /Save Changes/i }).click();

      // Employee's already-open page should unlock LIVE without reload!
      await expect(empPage.getByRole('heading', { name: projTitle })).toBeVisible();

      // 7. Admin creates a task assigned to the Employee -> Employee sees it LIVE + persists on reload
      await adminPage.goto(createdProjectUrlPath);
      await adminPage.getByRole('button', { name: /Execution Kanban Board/i }).click();
      await adminPage.getByRole('button', { name: /New Task/i }).click();
      const taskTitle = `E2E Task ${suffix}`;
      await adminPage.getByPlaceholder(/Configure Stripe Webhook Handler/i).fill(taskTitle);
      await adminPage.locator('select[name="assignee_id"], select').filter({ hasText: empName }).first().selectOption({ label: empName }).catch(async () => {
        // Fallback: select by option containing empName
        const selects = adminPage.locator('form select');
        const count = await selects.count();
        for (let i = 0; i < count; i++) {
          const text = await selects.nth(i).textContent();
          if (text?.includes(empName)) {
            const optVal = await selects.nth(i).locator('option', { hasText: empName }).getAttribute('value');
            if (optVal) await selects.nth(i).selectOption(optVal);
            break;
          }
        }
      });
      await adminPage.getByRole('button', { name: /Add Task/i }).click();

      await expect(adminPage.getByText(taskTitle)).toBeVisible();
      await empPage.getByRole('button', { name: /Execution Kanban Board/i }).click();
      await expect(empPage.getByText(taskTitle)).toBeVisible();

      // Reload both browsers -> task must persist!
      await adminPage.reload();
      await empPage.reload();
      await adminPage.getByRole('button', { name: /Execution Kanban Board/i }).click();
      await expect(adminPage.getByText(taskTitle)).toBeVisible();
      await empPage.getByRole('button', { name: /Execution Kanban Board/i }).click();
      await expect(empPage.getByText(taskTitle)).toBeVisible();

      // 8. Admin deletes the task + unassigns the project in /team -> Employee loses access LIVE (no logout!)
      await adminPage.locator('button[title="Task actions"]').first().click();
      await adminPage.getByRole('button', { name: /Delete Task/i }).click();
      await adminPage.getByRole('button', { name: /Delete Task/i }).last().click();
      await expect(empPage.getByText(taskTitle)).toHaveCount(0);

      await adminPage.goto('/team');
      await empRow.getByRole('button', { name: /Edit Details/i }).click();
      await adminPage.locator('label', { hasText: projTitle }).click();
      await adminPage.getByRole('button', { name: /Save Changes/i }).click();

      // Employee's already-open project page must show Access Denied LIVE without refresh or logout!
      await expect(empPage.getByText('Project Not Found or Access Denied')).toBeVisible();
      // 9. Admin disables Employee -> Employee is kicked to /login LIVE!
      await empRow.getByRole('button', { name: /Disable/i }).click();
      await empPage.waitForURL(/\/login/);

      expect(pageErrors).toEqual([]);
    } finally {
      // Cleanup test project & test employee so dev DB stays clean
      try {
        if (createdProjectUrlPath) {
          await adminPage.goto(createdProjectUrlPath);
          const deleteBtn = adminPage.getByRole('button', { name: /Delete Project/i });
          if (await deleteBtn.isVisible().catch(() => false)) {
            await deleteBtn.click();
            const confirmBtn = adminPage.getByRole('button', { name: /Permanently Delete/i });
            if (await confirmBtn.isVisible().catch(() => false)) {
              await confirmBtn.click();
            }
          }
        }
        await adminPage.goto('/team');
        const empRow = adminPage.locator('div', { hasText: empEmail }).filter({
          has: adminPage.getByRole('button', { name: /Delete/i }),
        }).last();
        if (await empRow.isVisible().catch(() => false)) {
          await empRow.getByRole('button', { name: /Delete/i }).click();
          const confirmDel = adminPage.getByRole('button', { name: /Confirm Delete|Permanently Delete/i });
          if (await confirmDel.isVisible().catch(() => false)) {
            await confirmDel.click();
          }
        }
      } catch {}

      await adminCtx.close();
      await empCtx.close();
    }
  });
});
