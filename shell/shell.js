'use strict';

(() => {
  const SLOTS = {
    'weekly-report': {
      title: '周报助手',
      active: true,
    },
    'qhse-monthly': {
      title: 'QHSE 月报',
      active: true,
    },
    'wkc3-chronicle': {
      title: 'WKC3 大事记',
      active: true,
    },
    'guomai-weishuo': {
      title: '国脉微说',
      active: true,
    },
  };

  const DEFAULT_SLOT = 'weekly-report';
  const tabs = Array.from(document.querySelectorAll('.wb-tab'));
  const frames = new Map(
    Array.from(document.querySelectorAll('.wb-frame[data-slot-frame]')).map((frame) => [
      frame.dataset.slotFrame,
      frame,
    ])
  );
  const placeholder = document.getElementById('slotPlaceholder');
  const placeholderNo = document.getElementById('placeholderNo');
  const placeholderTitle = document.getElementById('placeholderTitle');
  const placeholderDesc = document.getElementById('placeholderDesc');
  const placeholderPath = document.getElementById('placeholderPath');
  const backBtn = document.getElementById('backToWeeklyBtn');

  function resolveSlot() {
    const key = window.location.hash.slice(1).split('?')[0].trim();
    return Object.hasOwn(SLOTS, key) ? key : DEFAULT_SLOT;
  }

  function render(slotKey) {
    const slot = SLOTS[slotKey];
    tabs.forEach((tab) => {
      const isCurrent = tab.dataset.slot === slotKey;
      tab.classList.toggle('active', isCurrent);
      if (isCurrent) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });

    document.title = `${slot.title} · 运营工作台`;

    if (slot.active) {
      placeholder.hidden = true;
      frames.forEach((frame, key) => {
        frame.hidden = key !== slotKey;
      });
      return;
    }

    frames.forEach((frame) => {
      frame.hidden = true;
    });
    placeholderNo.textContent = slot.no;
    placeholderTitle.textContent = slot.title;
    placeholderDesc.textContent = slot.desc;
    placeholderPath.textContent = slot.path;
    placeholder.hidden = false;
  }

  function go(slotKey) {
    const target = `#${slotKey}`;
    if (window.location.hash !== target) window.location.hash = target;
    render(slotKey);
  }

  tabs.forEach((tab) => tab.addEventListener('click', () => go(tab.dataset.slot)));
  backBtn.addEventListener('click', () => go(DEFAULT_SLOT));
  window.addEventListener('hashchange', () => render(resolveSlot()));

  render(resolveSlot());
})();
