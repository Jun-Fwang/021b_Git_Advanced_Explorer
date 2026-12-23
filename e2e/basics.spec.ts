import { expect, test, type Locator, type Page } from '@playwright/test';

/** Runs against the web build, which shows the in-memory demo drives (C:\, D:\). */

const panel = (page: Page, side: 0 | 1 | 2 | 3) => page.locator(`.panel[data-side="${side}"]`);
const list = (page: Page, side: 0 | 1 | 2 | 3) => page.locator(`.file-list[data-side="${side}"]`);
const row = (page: Page, side: 0 | 1 | 2 | 3, name: string) =>
  list(page, side).locator('.file-row', { has: page.locator(`.file-name:text-is("${name}")`) });

test.beforeEach(async ({ page }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/');
  await expect(row(page, 0, 'Users')).toBeVisible();
});

test('opens folders, goes back and up (F-1, T-1)', async ({ page }) => {
  await row(page, 0, 'Users').dblclick();
  await row(page, 0, 'demo').dblclick();
  await expect(panel(page, 0).getByLabel('주소')).toHaveValue('C:\\Users\\demo');
  await page.keyboard.press('Backspace');
  await expect(panel(page, 0).getByLabel('주소')).toHaveValue('C:\\Users');
  await page.keyboard.press('Alt+ArrowUp');
  await expect(panel(page, 0).getByLabel('주소')).toHaveValue('C:\\');
});

test('typing a path in the address bar opens it', async ({ page }) => {
  const address = panel(page, 1).getByLabel('주소');
  await address.fill('c:/users/demo/documents');
  await address.press('Enter');
  await expect(row(page, 1, '보고서.docx')).toBeVisible();
  // Numbers in names sort like Windows: 2 before 10.
  const names = await list(page, 1).locator('.file-name').allTextContents();
  expect(names.indexOf('회의록 2.txt')).toBeLessThan(names.indexOf('회의록 10.txt'));
});

test('a typed folder that is not there is an error and the panel stays', async ({ page }) => {
  const shown: string[] = [];
  page.on('dialog', (dialog) => void shown.push(dialog.message()));
  const address = panel(page, 1).getByLabel('주소');
  await address.fill('D:\\없는 폴더\\하위');
  await address.press('Enter');
  await expect.poll(() => shown.join()).toContain('폴더를 찾을 수 없습니다');
  await address.blur();
  await expect(address).toHaveValue('D:\\');
  await expect(row(page, 1, '프로젝트')).toBeVisible();
});

test('new folder, rename, copy to the other panel and delete (F-2..F-6)', async ({ page }) => {
  await list(page, 0).focus();
  await page.keyboard.press('Control+Shift+N');
  const input = page.getByLabel('새 이름');
  await expect(input).toBeVisible();
  await input.fill('작업');
  await input.press('Enter');
  await expect(row(page, 0, '작업')).toHaveAttribute('aria-selected', 'true');

  await page.keyboard.press('F2');
  await page.getByLabel('새 이름').fill('작업 2026');
  await page.keyboard.press('Enter');
  await expect(row(page, 0, '작업 2026')).toBeVisible();

  await page.keyboard.press('Control+C');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Control+V');
  await expect(row(page, 1, '작업 2026')).toHaveAttribute('aria-selected', 'true');
  await expect(row(page, 0, '작업 2026')).toBeVisible();

  await page.keyboard.press('Delete');
  await expect(row(page, 1, '작업 2026')).toHaveCount(0);
});

test('cut and paste moves the item', async ({ page }) => {
  await row(page, 1, '백업').click();
  await page.keyboard.press('Control+X');
  await row(page, 0, 'Users').click();
  await page.keyboard.press('Control+V');
  await expect(row(page, 0, '백업')).toBeVisible();
  await expect(row(page, 1, '백업')).toHaveCount(0);
});

test('name filter shows only matching items', async ({ page }) => {
  await panel(page, 1).getByLabel('이름 필터').fill('프로');
  await expect(list(page, 1).locator('.file-row')).toHaveCount(1);
  await expect(panel(page, 1).locator('.panel-status')).toContainText('항목 1개');
});

test('tabs open, close and come back after a restart (T-2, T-4)', async ({ page }) => {
  await list(page, 0).focus();
  await page.keyboard.press('Control+T');
  await row(page, 0, 'Windows').dblclick();
  await expect(panel(page, 0).getByRole('tab')).toHaveCount(2);
  await page.reload();
  await expect(panel(page, 0).locator('.tab-label')).toHaveText(['C:', 'Windows']);
  await expect(panel(page, 0).getByRole('tab', { selected: true }).locator('.tab-label')).toHaveText('Windows');
  await list(page, 0).focus();
  await page.keyboard.press('Control+W');
  await expect(panel(page, 0).getByRole('tab')).toHaveCount(1);
});

test('hides the right panel and hidden files from the View menu (V-1, V-2)', async ({ page }) => {
  await page.getByRole('button', { name: '보기' }).dispatchEvent('mousedown');
  await page.getByRole('menuitem', { name: /^창 1개\s*Ctrl/ }).click();
  await expect(panel(page, 1)).toHaveCount(0);

  await row(page, 0, 'Users').dblclick();
  await row(page, 0, 'demo').dblclick();
  // Only the Windows hidden attribute hides, as in Windows Explorer: `.config` stays visible.
  await expect(row(page, 0, '.config')).toBeVisible();
  await expect(row(page, 0, 'AppData')).toHaveCount(0);
  await page.keyboard.press('Control+H');
  await expect(row(page, 0, 'AppData')).toBeVisible();
});

test('a tab whose folder was removed opens the nearest parent (T-6)', async ({ page }) => {
  const address = panel(page, 1).getByLabel('주소');
  await address.fill('D:\\프로젝트\\src');
  await address.press('Enter');
  await expect(row(page, 1, 'main.ts')).toBeVisible();

  const left = panel(page, 0).getByLabel('주소');
  await left.fill('D:\\');
  await left.press('Enter');
  await row(page, 0, '프로젝트').click();
  await page.keyboard.press('Delete');
  await expect(row(page, 0, '프로젝트')).toHaveCount(0);

  await expect(panel(page, 1).getByLabel('주소')).toHaveValue('D:\\');
  await expect(panel(page, 1).locator('.panel-status')).toContainText("'프로젝트' 폴더가 없어 상위 폴더를 열었습니다");
});

test('tabs follow a renamed folder (T-7)', async ({ page }) => {
  const address = panel(page, 1).getByLabel('주소');
  await address.fill('D:\\프로젝트\\src');
  await address.press('Enter');
  const left = panel(page, 0).getByLabel('주소');
  await left.fill('D:\\');
  await left.press('Enter');
  await row(page, 0, '프로젝트').click();
  await page.keyboard.press('F2');
  await page.getByLabel('새 이름').fill('제품');
  await page.keyboard.press('Enter');
  await expect(panel(page, 1).getByLabel('주소')).toHaveValue('D:\\제품\\src');
  await expect(row(page, 1, 'main.ts')).toBeVisible();
});

test('drives show their names (S-1)', async ({ page }) => {
  await expect(page.getByRole('navigation', { name: '빠른 이동' })).toContainText('자료 (D:)');
  await expect(page.getByRole('navigation', { name: '빠른 이동' })).toContainText('로컬 디스크 (C:)');
});

test('Ctrl+= / Ctrl+- / Ctrl+0 zoom the window and the level is kept (V-5)', async ({ page }) => {
  const zoom = () => page.evaluate(() => document.documentElement.style.zoom);
  await list(page, 0).focus();
  await page.keyboard.press('Control+Equal');
  await expect.poll(zoom).toBe('1.1');
  await page.reload();
  await expect.poll(zoom).toBe('1.1');
  await list(page, 0).focus();
  await page.keyboard.press('Control+Minus');
  await page.keyboard.press('Control+Minus');
  await expect.poll(zoom).toBe('0.9');
  await page.keyboard.press('Control+0');
  await expect.poll(zoom).toBe('');
});

test('folders unfold in place with the arrow, ←/→ and Ctrl+[ / Ctrl+] (F-20)', async ({ page }) => {
  const twisty = (name: string) => row(page, 1, name).locator('.twisty');
  await twisty('프로젝트').click();
  await expect(row(page, 1, 'README.md')).toBeVisible();
  await expect(panel(page, 1).getByLabel('주소')).toHaveValue('D:\\');
  await expect(panel(page, 1).locator('.panel-status')).toContainText('항목 2개');

  // → unfolds the selected folder, ← on an item goes to its folder, ← on the folder folds it.
  await row(page, 1, 'src').click();
  await page.keyboard.press('ArrowRight');
  await expect(row(page, 1, 'main.ts')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(row(page, 1, 'main.ts')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(row(page, 1, 'src')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(row(page, 1, 'main.ts')).toHaveCount(0);

  // A change inside an unfolded folder keeps it unfolded.
  await row(page, 1, 'README.md').click();
  await page.keyboard.press('Delete');
  await expect(row(page, 1, 'README.md')).toHaveCount(0);
  await expect(row(page, 1, '설계 검토.pdf')).toBeVisible();

  // Ctrl+] unfolds one more level each press; Ctrl+[ folds everything.
  await page.keyboard.press('Control+BracketRight');
  await expect(row(page, 1, 'main.ts')).toBeVisible();
  await page.keyboard.press('Control+BracketLeft');
  await expect(row(page, 1, 'src')).toHaveCount(0);
  await expect(row(page, 1, '프로젝트')).toBeVisible();
});

/** Presses on `from`, moves in steps and lets go on `to`, as a person drags. */
async function dragWithMouse(page: Page, from: Locator, to: Locator, ctrl = false) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + 30, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + a.height / 2 + 4, { steps: 3 });
  if (ctrl) await page.keyboard.down('Control');
  await page.mouse.move(b.x + 30, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  if (ctrl) await page.keyboard.up('Control');
}

test('dragging files moves them, with Ctrl copies, onto a folder or another panel (F-5)', async ({ page }) => {
  await row(page, 0, 'Users').dblclick();
  await row(page, 0, 'demo').dblclick();
  await row(page, 0, 'Downloads').dblclick();
  // Onto the 프로젝트 folder of the right panel, with Ctrl: a copy.
  await dragWithMouse(page, row(page, 0, 'setup.zip'), row(page, 1, '프로젝트'), true);
  await expect(row(page, 0, 'setup.zip')).toBeVisible();
  await row(page, 1, '프로젝트').dblclick();
  await expect(row(page, 1, 'setup.zip')).toBeVisible();
  // Onto the empty part of the right panel, without Ctrl: a move.
  await dragWithMouse(page, row(page, 0, '사진.png'), list(page, 1).locator('.file-row').last());
  await expect(row(page, 1, '사진.png')).toBeVisible();
  await expect(row(page, 0, '사진.png')).toHaveCount(0);
  // A short press without moving is a click, not a drag.
  await row(page, 1, 'README.md').click();
  await expect(row(page, 1, 'README.md')).toHaveAttribute('aria-selected', 'true');
});

test('dragging a tab reorders it or moves it to the other panel (T-3)', async ({ page }) => {
  const tabs = (side: 0 | 1) => panel(page, side).getByRole('tab');
  await list(page, 0).focus();
  await page.keyboard.press('Control+t');
  await expect(tabs(0)).toHaveCount(2);
  await dragWithMouse(page, tabs(0).nth(1), tabs(1).first());
  await expect(tabs(0)).toHaveCount(1);
  await expect(tabs(1)).toHaveCount(2);
});

test('tab groups keep both panels like workspaces and switch between them (S-6)', async ({ page }) => {
  const tabs = (side: 0 | 1) => panel(page, side).getByRole('tab');
  const title = (box: number) => page.locator('h2.group-title').nth(box);
  const nameButton = (box: number) => title(box).locator('.group-name');
  const folders = (name: string) => page.getByRole('list', { name, exact: true }).getByRole('button');
  const favs = page.getByRole('list', { name: '즐겨찾기' }).getByRole('button');
  // The window starts on group 1, which keeps what both panels show.
  await expect(title(0)).toHaveClass(/current/);
  await expect(folders('그룹 1 왼쪽')).toHaveText([/C:/]);
  await expect(folders('그룹 1 오른쪽')).toHaveText([/D:/]);
  await nameButton(0).dblclick();
  await page.getByRole('textbox', { name: '그룹 이름' }).fill('알렉산드리아');
  await page.keyboard.press('Enter');
  await list(page, 0).focus();
  await page.keyboard.press('Control+t');
  await row(page, 0, 'Users').dblclick();
  await expect(folders('알렉산드리아 왼쪽')).toHaveText([/C:/, /Users/]);
  // An empty group starts from the tabs shown; group 1 keeps its own.
  await nameButton(1).click();
  await expect(title(1)).toHaveClass(/current/);
  await expect(tabs(0)).toHaveCount(2);
  await tabs(0).nth(1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^탭 닫기/ }).click();
  await row(page, 0, 'Windows').dblclick();
  await expect(folders('그룹 2 왼쪽')).toHaveText([/Windows/]);
  await expect(folders('알렉산드리아 왼쪽')).toHaveText([/C:/, /Users/]);
  // Back to group 1: both panels come back as they were, with the same active tab; group 2 is kept.
  await nameButton(0).click();
  await expect(tabs(0)).toHaveText([/C:/, /Users/]);
  await expect(tabs(0).nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs(1)).toHaveText([/D:/]);
  await expect(folders('그룹 2 왼쪽')).toHaveText([/Windows/]);
  // A folder under a group sends the current tab there (no new tab).
  await folders('그룹 2 왼쪽').first().click();
  await expect(tabs(0)).toHaveCount(2);
  await expect(tabs(0).nth(1)).toHaveText(/Windows/);
  await expect(folders('알렉산드리아 왼쪽')).toHaveText([/C:/, /Windows/]);
  // Kept after a restart.
  await page.reload();
  await expect(title(0)).toHaveClass(/current/);
  await expect(title(0)).toContainText('알렉산드리아');
  await expect(folders('그룹 2 왼쪽')).toHaveText([/Windows/]);
  // A tab dropped on another group is added to the same side there and stays open; on favorites it is added too.
  await dragWithMouse(page, tabs(1).first(), title(2));
  await expect(folders('그룹 3 오른쪽')).toHaveText([/D:/]);
  await expect(tabs(1)).toHaveCount(1);
  await dragWithMouse(page, tabs(1).first(), page.getByRole('heading', { name: '⭐ 즐겨찾기' }));
  await expect(favs).toHaveText([/D:/]);
  // A group's folder dropped on a tab bar opens there as a new tab.
  await dragWithMouse(page, folders('그룹 2 왼쪽').first(), tabs(1).first());
  await expect(tabs(1)).toHaveText([/Windows/, /D:/]);
  // A group folds away, and stays folded.
  await title(2).getByRole('button', { name: '그룹 3 접기' }).click();
  await expect(folders('그룹 3 오른쪽')).toHaveCount(0);
  await page.reload();
  await expect(title(2).getByRole('button', { name: '그룹 3 펼치기' })).toBeVisible();
});

test('more tab groups are added with + and deleted from the menu (S-7)', async ({ page }) => {
  const title = (box: number) => page.locator('h2.group-title').nth(box);
  const titles = page.locator('h2.group-title');
  await expect(titles).toHaveCount(3);
  // A new group is added at the end and named right away.
  await page.getByRole('button', { name: '＋ 그룹 추가' }).click();
  await page.getByRole('textbox', { name: '그룹 이름' }).fill('넷째');
  await page.keyboard.press('Enter');
  await expect(titles).toHaveCount(4);
  await expect(title(3)).toContainText('넷째');
  // The group the window is on cannot be deleted.
  await title(3).locator('.group-name').click();
  await expect(title(3)).toHaveClass(/current/);
  await title(3).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: '그룹 삭제' })).toBeDisabled();
  await page.keyboard.press('Escape');
  // Deleting a group before it keeps the window on the same group.
  await title(1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '그룹 삭제' }).click();
  await expect(titles).toHaveCount(3);
  await expect(title(2)).toContainText('넷째');
  await expect(title(2)).toHaveClass(/current/);
  // Kept after a restart, and a group that keeps tabs is deleted after asking.
  await page.reload();
  await expect(titles).toHaveCount(3);
  await expect(title(2)).toHaveClass(/current/);
  let asked = '';
  page.once('dialog', (d) => void (asked = d.message()));
  await title(0).locator('.group-name').click();
  await title(2).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '그룹 삭제' }).click();
  await expect(titles).toHaveCount(2);
  expect(asked).toContain('넷째');
  await page.reload();
  await expect(titles).toHaveCount(2);
});

test('columns resize, fit on header double-click, move, and are kept (F-13)', async ({ page }) => {
  const header = (name: string) => panel(page, 0).getByRole('columnheader', { name, exact: true });
  const width = async (name: string) => (await header(name).boundingBox())!.width;
  const sizeCell = row(page, 0, 'Users').locator('.col-size');
  // Drag the size column's right edge 60px wider: header and rows follow.
  const grip = (await panel(page, 0).getByRole('separator', { name: '크기 열 너비' }).boundingBox())!;
  const before = await width('크기');
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + 60, grip.y + grip.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => width('크기')).toBeCloseTo(before + 60, 0);
  expect((await sizeCell.boundingBox())!.width).toBeCloseTo(before + 60, 0);
  // Double-click on the title fits the width to the contents and leaves the sort alone.
  await header('종류').dblclick();
  await expect(header('이름')).toHaveAttribute('aria-sort', 'ascending');
  const typeCell = row(page, 0, 'Users').locator('.col-type');
  expect(await typeCell.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await width('종류')).toBeLessThan(110);
  // A plain click still sorts.
  await header('크기').click();
  await expect(header('크기')).toHaveAttribute('aria-sort', 'ascending');
  // Drag the 수정한 날짜 title before 이름.
  await dragWithMouse(page, header('수정한 날짜'), header('이름'));
  const order = () => panel(page, 0).getByRole('columnheader').allTextContents();
  await expect.poll(order).toEqual(['수정한 날짜', '이름', '크기▲', '종류', '메모']);
  await expect(header('크기')).toHaveAttribute('aria-sort', 'ascending');
  const cells = await row(page, 0, 'Users')
    .locator('> span')
    .evaluateAll((els) => els.map((e) => e.className));
  expect(cells).toEqual(['col-modified', 'col-name', 'col-size', 'col-type', 'col-memo']);
  // Kept after a restart.
  await page.reload();
  await expect.poll(order).toEqual(['수정한 날짜', '이름', '크기▲', '종류', '메모']);
  expect(await width('크기')).toBeCloseTo(before + 60, 0);
});

test('the sidebar edge and the border between the panels can be dragged (021 splitter)', async ({ page }) => {
  const left = async () => (await panel(page, 0).boundingBox())!;
  const drag = async (name: string, dx: number) => {
    const g = (await page.getByRole('separator', { name }).boundingBox())!;
    await page.mouse.move(g.x + g.width / 2, g.y + 200);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width / 2 + dx, g.y + 200, { steps: 5 });
    await page.mouse.up();
  };
  const start = await left();
  await drag('두 패널 사이 경계', -100);
  await expect.poll(async () => (await left()).width).toBeCloseTo(start.width - 100, 0);
  await drag('왼쪽 목록 너비', 50);
  await expect.poll(async () => (await left()).x).toBeCloseTo(start.x + 50, 0);
  await page.reload();
  await expect.poll(async () => (await left()).x).toBeCloseTo(start.x + 50, 0);
  // Double-click splits the panels in half again.
  await page.getByRole('separator', { name: '두 패널 사이 경계' }).dblclick();
  const halves = [(await left()).width, (await panel(page, 1).boundingBox())!.width];
  expect(halves[0]).toBeCloseTo(halves[1], 0);
});

test('empty space menu copies the folder path; buttons show where they go', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await row(page, 0, 'Users').dblclick();
  await expect(panel(page, 0).getByRole('button', { name: '뒤로' })).toHaveAttribute('title', '뒤로: C:\\ (Alt+←)');
  await expect(panel(page, 0).getByRole('button', { name: '상위 폴더' })).toHaveAttribute(
    'title',
    '상위 폴더: C:\\ (Alt+↑)',
  );
  const box = (await list(page, 0).boundingBox())!;
  await page.mouse.click(box.x + 40, box.y + box.height - 20, { button: 'right' });
  await page.getByRole('menuitem', { name: /이 폴더 경로 복사/ }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('C:\\Users');
});

test('tab menu names a tab and closes the other tabs (T-5, T-8)', async ({ page }) => {
  const tabs = panel(page, 1).getByRole('tab');
  await list(page, 1).focus();
  await page.keyboard.press('Control+t');
  await expect(tabs).toHaveCount(2);
  await tabs.first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: /탭 이름 바꾸기/ }).click();
  const input = panel(page, 1).getByLabel('탭 이름');
  await input.fill('자료함');
  await input.press('Enter');
  await expect(tabs.first()).toHaveText(/자료함/);
  await page.reload();
  await expect(tabs.first()).toHaveText(/자료함/);
  await tabs.first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: /다른 탭 모두 닫기/ }).click();
  await expect(tabs).toHaveCount(1);
  // Going to another folder drops the tab's own name.
  await row(page, 1, '백업').dblclick();
  await expect(tabs.first()).toHaveText(/백업/);
});

test('folder menu makes a folder inside, a same-name folder, and empties a folder (F-21)', async ({ page }) => {
  const menuItem = async (name: string, item: string) => {
    await row(page, 1, name).click({ button: 'right' });
    await page.getByRole('menuitem', { name: item }).click();
  };
  await menuItem('프로젝트', '하위 새 폴더 만들기');
  const rename = list(page, 1).getByLabel('새 이름');
  await expect(rename).toHaveValue('새 폴더');
  await rename.fill('안쪽');
  await rename.press('Enter');
  await expect(row(page, 1, '안쪽')).toBeVisible();
  await expect(row(page, 1, 'README.md')).toBeVisible();
  await menuItem('백업', '동일 폴더 만들기');
  await expect(list(page, 1).getByLabel('새 이름')).toHaveValue('백업 (2)');
  await list(page, 1).getByLabel('새 이름').press('Enter');
  await expect(row(page, 1, '백업 (2)')).toBeVisible();
  await menuItem('프로젝트', '폴더 비우기');
  await expect(row(page, 1, 'README.md')).toHaveCount(0);
  await row(page, 1, '프로젝트').dblclick();
  await expect(list(page, 1)).toContainText('빈 폴더입니다.');
});

test('Enter on several items goes into the first chosen folder (F-3)', async ({ page }) => {
  await panel(page, 1).getByLabel('주소').fill('C:\\Users\\demo\\Documents');
  await panel(page, 1).getByLabel('주소').press('Enter');
  await row(page, 1, '보고서.docx').click();
  await row(page, 1, '예산').click({ modifiers: ['Control'] });
  await page.keyboard.press('Enter');
  await expect(panel(page, 1).getByLabel('주소')).toHaveValue('C:\\Users\\demo\\Documents\\예산');
});

test('Ctrl+Z and the undo button take back a rename, a move and a copy (F-9)', async ({ page }) => {
  // Rename, then Ctrl+Z.
  await row(page, 1, '백업').click();
  await page.keyboard.press('F2');
  await list(page, 1).getByLabel('새 이름').fill('백업 옛날');
  await page.keyboard.press('Enter');
  await expect(row(page, 1, '백업 옛날')).toBeVisible();
  await page.keyboard.press('Control+Z');
  await expect(row(page, 1, '백업')).toBeVisible();
  await expect(row(page, 1, '백업 옛날')).toHaveCount(0);
  // Move (cut and paste) into the left panel, then the toolbar button.
  await row(page, 1, '백업').click();
  await page.keyboard.press('Control+X');
  await row(page, 0, 'Users').click();
  await page.keyboard.press('Control+V');
  await expect(row(page, 0, '백업')).toBeVisible();
  const undoButton = panel(page, 0).getByRole('button', { name: '실행 취소' });
  await expect(undoButton).toHaveAttribute('title', /'백업' 이동/);
  await undoButton.click();
  await expect(row(page, 1, '백업')).toBeVisible();
  await expect(row(page, 0, '백업')).toHaveCount(0);
  // Copy, then Ctrl+Z sends the copy to the recycle bin (the confirmation is accepted).
  await row(page, 1, '백업').click();
  await page.keyboard.press('Control+C');
  await row(page, 0, 'Users').click();
  await page.keyboard.press('Control+V');
  await expect(row(page, 0, '백업')).toBeVisible();
  await page.keyboard.press('Control+Z');
  await expect(row(page, 0, '백업')).toHaveCount(0);
  await expect(row(page, 1, '백업')).toBeVisible();
  await expect(undoButton).toBeDisabled();
});

test('the window splits into up to four panels with the picture buttons (V-11)', async ({ page }) => {
  const layout = (name: string) => panel(page, 0).getByRole('button', { name, exact: true });
  const tabs = (side: 0 | 1 | 2 | 3) => panel(page, side).getByRole('tab');
  const box = async (side: 0 | 1 | 2 | 3) => (await panel(page, side).boundingBox())!;
  await expect(layout('좌우 2분할')).toHaveAttribute('aria-pressed', 'true');
  await layout('4분할').click();
  await expect(page.locator('.panel')).toHaveCount(4);
  await expect(panel(page, 2).getByLabel('주소')).toHaveValue('C:\\');
  await expect(panel(page, 3).getByLabel('주소')).toHaveValue('D:\\');
  // Top-left, top-right, bottom-left, bottom-right.
  const [a, b, c, d] = [await box(0), await box(1), await box(2), await box(3)];
  expect(b.x).toBeGreaterThan(a.x);
  expect(c.y).toBeGreaterThan(a.y);
  expect(Math.abs(c.x - a.x)).toBeLessThan(2);
  expect(Math.abs(d.y - c.y)).toBeLessThan(2);
  await expect(page.getByRole('separator', { name: '위아래 패널 사이 경계' })).toBeVisible();
  // Tab goes through the panels in reading order.
  await list(page, 1).focus();
  await page.keyboard.press('Tab');
  await expect(panel(page, 2)).toHaveClass(/focused/);
  // The other panel of the lower-left one is the lower-right one.
  await page.keyboard.press('Control+t');
  await tabs(2).nth(1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '반대쪽 패널로 옮기기' }).click();
  await expect(tabs(2)).toHaveCount(1);
  await expect(tabs(3)).toHaveCount(2);
  // Hidden panels keep their tabs.
  await layout('좌우 2분할').click();
  await expect(page.locator('.panel')).toHaveCount(2);
  await layout('4분할').click();
  await expect(tabs(3)).toHaveCount(2);
  // Stacked: the upper and lower panels; the menu has the layouts too.
  await layout('상하 2분할').click();
  await expect(page.locator('.panel')).toHaveCount(2);
  await expect(panel(page, 2)).toBeVisible();
  await expect(panel(page, 1)).toHaveCount(0);
  await page.getByRole('button', { name: '보기' }).dispatchEvent('mousedown');
  await expect(page.getByRole('menuitem', { name: '상하 2분할' })).toBeVisible();
  await page.keyboard.press('Escape');
  // Ctrl+D hides the split and brings back the last one; Ctrl+Alt+1~4 pick a layout (V-12).
  await list(page, 0).focus();
  await page.keyboard.press('Control+d');
  await expect(page.locator('.panel')).toHaveCount(1);
  await page.keyboard.press('Control+d');
  await expect(panel(page, 2)).toBeVisible();
  await expect(panel(page, 1)).toHaveCount(0);
  await page.keyboard.press('Control+Alt+4');
  await expect(page.locator('.panel')).toHaveCount(4);
  await page.keyboard.press('Control+Alt+2');
  await expect(layout('좌우 2분할')).toHaveAttribute('aria-pressed', 'true');
  await expect(layout('4분할')).toHaveAttribute('title', /Ctrl\+Alt\+4/);
  // A tab group keeps its layout; the layout is kept after a restart.
  const nameButton = (n: number) => page.locator('h2.group-title').nth(n).locator('.group-name');
  await layout('4분할').click();
  await nameButton(1).click();
  await layout('창 1개').click();
  await expect(page.locator('.panel')).toHaveCount(1);
  await nameButton(0).click();
  await expect(page.locator('.panel')).toHaveCount(4);
  await expect(tabs(3)).toHaveCount(2);
  await page.reload();
  await expect(page.locator('.panel')).toHaveCount(4);
  await expect(layout('4분할')).toHaveAttribute('aria-pressed', 'true');
});

test('toolbar buttons fold, unfold and hide the right panel (021 toolbar)', async ({ page }) => {
  await panel(page, 1).getByRole('button', { name: '폴더 한 단계 더 펼치기' }).click();
  await expect(row(page, 1, 'README.md')).toBeVisible();
  await panel(page, 1).getByRole('button', { name: '폴더 모두 접기' }).click();
  await expect(row(page, 1, 'README.md')).toHaveCount(0);
  await panel(page, 0).getByRole('button', { name: '창 1개' }).click();
  await expect(panel(page, 1)).toHaveCount(0);
  await panel(page, 0).getByRole('button', { name: '좌우 2분할' }).click();
  await expect(panel(page, 1)).toBeVisible();
});

test('memos: F3 and double-click edit, they follow a rename and are kept (F-10)', async ({ page }) => {
  const memo = (name: string) => row(page, 1, name).locator('.col-memo');
  await row(page, 1, '백업').click();
  await page.keyboard.press('F3');
  await list(page, 1).getByLabel('메모').fill('지난달 백업');
  await page.keyboard.press('Enter');
  await expect(memo('백업')).toHaveText('지난달 백업');
  // Rename: the memo follows.
  await page.keyboard.press('F2');
  await list(page, 1).getByLabel('새 이름').fill('보관');
  await page.keyboard.press('Enter');
  await expect(memo('보관')).toHaveText('지난달 백업');
  // Double-click on the memo edits it and does not open the folder.
  await memo('보관').dblclick();
  await list(page, 1).getByLabel('메모').fill('고친 메모');
  await page.keyboard.press('Enter');
  await expect(panel(page, 1).getByLabel('주소')).toHaveValue('D:\\');
  await expect(memo('보관')).toHaveText('고친 메모');
  // Kept after a restart (the demo disk starts over, so on a folder that is there again).
  await row(page, 1, '프로젝트').click();
  await page.keyboard.press('F3');
  await list(page, 1).getByLabel('메모').fill('계속 남는 메모');
  await page.keyboard.press('Enter');
  await page.reload();
  await expect(memo('프로젝트')).toHaveText('계속 남는 메모');
  // Escape leaves it as it was.
  await row(page, 1, '프로젝트').click();
  await page.keyboard.press('F3');
  await list(page, 1).getByLabel('메모').fill('버릴 글');
  await page.keyboard.press('Escape');
  await expect(memo('프로젝트')).toHaveText('계속 남는 메모');
});

test('favorites: add from the folder menu, open, reorder, follow a rename, remove (S-2)', async ({ page }) => {
  const favs = page.getByRole('list', { name: '즐겨찾기' }).getByRole('button');
  for (const name of ['프로젝트', '백업']) {
    await row(page, 1, name).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '즐겨찾기에 추가' }).click();
  }
  await expect(favs).toHaveText([/프로젝트/, /백업/]);
  await page.reload();
  await expect(favs).toHaveText([/프로젝트/, /백업/]);
  // Drag 백업 onto the upper part of 프로젝트: it goes above it.
  const a = (await favs.nth(1).boundingBox())!;
  const b = (await favs.nth(0).boundingBox())!;
  await page.mouse.move(a.x + 30, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 30, a.y + a.height / 2 - 6, { steps: 3 });
  await page.mouse.move(b.x + 30, b.y + 3, { steps: 8 });
  await page.mouse.up();
  await expect(favs).toHaveText([/백업/, /프로젝트/]);
  // A click opens it in the focused panel.
  await list(page, 0).focus();
  await favs.nth(1).click();
  await expect(panel(page, 0).getByLabel('주소')).toHaveValue('D:\\프로젝트');
  // Renaming the folder renames the favorite.
  await row(page, 1, '프로젝트').click();
  await page.keyboard.press('F2');
  await list(page, 1).getByLabel('새 이름').fill('프로젝트2');
  await page.keyboard.press('Enter');
  await expect(favs).toHaveText([/백업/, /프로젝트2/]);
  await favs.nth(0).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '즐겨찾기에서 제거' }).click();
  await expect(favs).toHaveText([/프로젝트2/]);
});

test('favorites: the star beside the address adds and removes the open folder (S-3)', async ({ page }) => {
  const favs = page.getByRole('list', { name: '즐겨찾기' }).getByRole('button');
  const star = (side: 0 | 1) => panel(page, side).getByRole('button', { name: '이 폴더 즐겨찾기' });
  await expect(star(1)).toHaveAttribute('aria-pressed', 'false');
  await expect(star(1)).toHaveText('☆');
  await star(1).click();
  await expect(star(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(star(1)).toHaveText('★');
  const address = await panel(page, 1).getByLabel('주소').inputValue();
  await expect(favs).toHaveCount(1);
  await expect(favs.first()).toHaveAttribute('title', address);
  // Opening another folder shows its own state; coming back shows the star again.
  await row(page, 1, '프로젝트').dblclick();
  await expect(star(1)).toHaveText('☆');
  await panel(page, 1).getByRole('button', { name: '뒤로' }).click();
  await expect(star(1)).toHaveText('★');
  await star(1).click();
  await expect(star(1)).toHaveText('☆');
  await expect(favs).toHaveCount(0);
});

test('"Open with" is on the menu of one file, not of a folder (F-23)', async ({ page }) => {
  const openWith = page.getByRole('menuitem', { name: '연결 프로그램...' });
  await row(page, 1, '프로젝트').dblclick();
  await row(page, 1, 'src').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: '새 탭에서 열기' })).toBeVisible();
  await expect(openWith).toHaveCount(0);
  await page.keyboard.press('Escape');
  await row(page, 1, 'README.md').click({ button: 'right' });
  // The demo disk has no apps: it says so instead of showing Windows' dialog.
  // The shared handler accepts it; this only reads what it said.
  const said = page.waitForEvent('dialog').then((d) => d.message());
  await openWith.click();
  expect(await said).toContain('설치한 앱에서만');
});

test('folder sizes: one by its button, all by the toolbar, selection adds them up (F-12)', async ({ page }) => {
  const size = (name: string) => row(page, 1, name).locator('.col-size');
  await expect(size('프로젝트').getByRole('button', { name: '폴더 크기 계산' })).toBeVisible();
  await size('프로젝트').getByRole('button', { name: '폴더 크기 계산' }).click();
  await expect(size('프로젝트')).toHaveText(/MB/);
  await expect(size('백업').getByRole('button')).toBeVisible();
  await panel(page, 1).getByRole('button', { name: '폴더 크기 모두 계산' }).click();
  await expect(size('백업')).toHaveText(/0/);
  await row(page, 1, '프로젝트').click();
  await expect(panel(page, 1).locator('.panel-status')).toContainText('MB');
});

test('zip: pack a folder, name it, unpack into a new folder and next to it (F-11)', async ({ page }) => {
  await row(page, 1, '프로젝트').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'ZIP으로 압축' }).click();
  const name = list(page, 1).getByLabel('새 이름');
  await expect(name).toHaveValue('프로젝트.zip');
  await name.fill('묶음.zip');
  await page.keyboard.press('Enter');
  await expect(row(page, 1, '묶음.zip')).toBeVisible();
  await row(page, 1, '묶음.zip').click({ button: 'right' });
  await page.getByRole('menuitem', { name: "'묶음' 폴더에 압축 풀기" }).click();
  await expect(row(page, 1, '묶음')).toBeVisible();
  await row(page, 1, '묶음.zip').click({ button: 'right' });
  await page.getByRole('menuitem', { name: '여기에 압축 풀기' }).click();
  await expect(row(page, 1, '프로젝트 (2)')).toBeVisible();
});

test('the name filter looks inside unfolded folders (F-14 filter)', async ({ page }) => {
  await row(page, 1, '프로젝트').locator('.twisty').click();
  await row(page, 1, 'src').locator('.twisty').click();
  await expect(row(page, 1, 'main.ts')).toBeVisible();
  await panel(page, 1).getByLabel('이름 필터').fill('main');
  // The folders on the way stay; what does not match goes.
  await expect(list(page, 1).getByRole('row')).toHaveText([/프로젝트/, /src/, /main\.ts/]);
  await panel(page, 1).getByLabel('이름 필터').fill('');
  await expect(row(page, 1, '백업')).toBeVisible();
});

test('a file another program puts in a shown folder appears by itself (F-14)', async ({ page }) => {
  await row(page, 1, '프로젝트').locator('.twisty').click();
  await expect(row(page, 1, 'README.md')).toBeVisible();
  await page.evaluate(() => {
    const fs = (globalThis as unknown as { demoFs: { outsideWrite(p: string): void } }).demoFs;
    fs.outsideWrite('D:\\새 보고서.txt');
    fs.outsideWrite('D:\\프로젝트\\안쪽 메모.txt');
  });
  await expect(row(page, 1, '새 보고서.txt')).toBeVisible();
  await expect(row(page, 1, '안쪽 메모.txt')).toBeVisible();
});

test('properties: Alt+Enter and the menu show size, contents and dates (F-18)', async ({ page }) => {
  await row(page, 1, '프로젝트').click();
  await page.keyboard.press('Alt+Enter');
  const dialog = page.getByRole('dialog', { name: '속성' });
  await expect(dialog).toContainText('프로젝트 속성');
  await expect(dialog.getByRole('row', { name: /크기/ })).toContainText('MB');
  await expect(dialog.getByRole('row', { name: /내용/ })).toContainText('파일 3개, 폴더 1개');
  await expect(dialog.getByRole('row', { name: /위치/ })).toContainText('D:\\');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await row(page, 1, '프로젝트').dblclick();
  await row(page, 1, 'README.md').click({ button: 'right' });
  await page.getByRole('menuitem', { name: '속성' }).click();
  await expect(dialog.getByRole('row', { name: /크기/ })).toContainText('3,000 바이트');
  await dialog.getByRole('button', { name: '확인' }).click();
  await expect(dialog).toBeHidden();
});

test('first run offers 021 settings and brings them over (U-4)', async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
  await page.addInitScript(() => {
    (globalThis as unknown as { demo021: unknown }).demo021 = {
      favorites: JSON.stringify({ version: 1, items: [{ text: '📁 프로젝트', path: 'D:/프로젝트' }] }),
      tabs: JSON.stringify({
        left: { paths: ['D:/프로젝트', 'D:/없는 폴더', 'C:/Users'], current_index: 0 },
        right: { paths: ['D:/백업'], current_index: 0 },
        active_side: 'left',
      }),
      memos: JSON.stringify({ 'D:/프로젝트/README.md': '021 메모' }),
    };
  });
  await page.reload();
  await expect(page.getByRole('list', { name: '즐겨찾기' }).getByRole('button')).toHaveText([/프로젝트/]);
  await expect(panel(page, 0).getByLabel('주소')).toHaveValue('D:\\프로젝트');
  await expect(panel(page, 0).getByRole('tab')).toHaveCount(2);
  await expect(panel(page, 1).getByLabel('주소')).toHaveValue('D:\\백업');
  await expect(row(page, 0, 'README.md').locator('.col-memo')).toHaveText('021 메모');
  // Only once: the next start does not ask again.
  await page.reload();
  await expect(panel(page, 0).getByRole('tab')).toHaveCount(2);
});
