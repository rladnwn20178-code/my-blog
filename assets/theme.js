'use strict';

const root = document.documentElement;
const button = document.querySelector('.theme-toggle');
const systemDark = matchMedia('(prefers-color-scheme: dark)');

function isDark() {
  return root.dataset.theme ? root.dataset.theme === 'dark' : systemDark.matches;
}

function updateButton() {
  button.textContent = isDark() ? '라이트 모드' : '다크 모드';
  button.setAttribute('aria-label', `${button.textContent}로 전환`);
}

button.addEventListener('click', () => {
  root.dataset.theme = isDark() ? 'light' : 'dark';
  try {
    localStorage.setItem('theme', root.dataset.theme);
  } catch {
    // 저장소를 쓸 수 없으면 현재 페이지에만 적용한다.
  }
  updateButton();
});

systemDark.addEventListener('change', updateButton);

// 뒤로 가기로 복원된 페이지에 다른 페이지에서 바꾼 테마를 반영한다.
addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  try {
    const theme = localStorage.getItem('theme');
    if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  } catch {}
  updateButton();
});

updateButton();
button.hidden = false;
