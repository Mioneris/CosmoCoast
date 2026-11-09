// Намеренное нарушение: Web Storage, IndexedDB и cookies (Playgama 3.2.1).
export function leak(): unknown[] {
  return [
    localStorage.getItem('save'),
    window.sessionStorage.getItem('save'),
    globalThis.indexedDB,
    document.cookie,
  ];
}
