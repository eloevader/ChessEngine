// Shared by the Lichess content script and the settings popup.
globalThis.reviewBadges = (() => {
  const TAG_COLOR = {
    book: '#a88865',
    brilliant: '#14b8a6',
    tactic:    '#b44bff',
    great:     '#3b82f6',
    best:      '#2ecc71',
    good:      '#a3c987',
    inaccuracy:'#f0c15c', // yellow
    mistake:   '#e6912c', // orange
    miss:      '#ff7769', // salmon
    blunder:   '#ca3431', // red
    pending:   '#888888',
  };

  const TAG_SYMBOL = {
    book: '📖',
    brilliant: '!!', tactic: '⚡', good: '✓', great: '!', best: '★',
    inaccuracy: '?!', mistake: '?', miss: '✕', blunder: '??', pending: '',
  };

  const TAG_LABEL = {
    book: 'Prep',
    brilliant: 'Insane', tactic: 'Tactic', good: 'Solid', great: 'Crucial', best: 'Top Pick',
    inaccuracy: 'Slip', mistake: 'Fumble', blunder: 'Disaster', miss: 'Overlooked', pending: 'Not analyzed',
  };

  const questionMark = '<path d="M2 6.5C2 3.8 4 1 8 1s6 2.2 6 5.5c0 4.8-4.2 5.2-4.2 8.5H5.6c0-5.6 4.2-5.5 4.2-8.3 0-1.3-.7-2-2-2S6 5.5 6 6.5Z"/><circle cx="7.7" cy="20" r="2.5"/>';
  const judgmentIcons = {
    great: [24, '<rect x="9.75" y="1" width="4.5" height="14" rx="1"/><circle cx="12" cy="20.5" r="2.5"/>'],
    brilliant: [18, '<path d="M2 1h5l-.6 14H2.6zM11 1h5l-.6 14h-3.8z"/><circle cx="4.5" cy="20.4" r="2.6"/><circle cx="13.5" cy="20.4" r="2.6"/>'],
    best: [24, '<path d="M12 1.5l3.4 6.9 7.6 1.1-5.5 5.4 1.3 7.6-6.8-3.6-6.8 3.6 1.3-7.6L1 9.5l7.6-1.1Z"/>'],
    good: [24, '<path d="M3 12l6 6L21 6" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'],
    miss: [24, '<path d="M5 5l14 14M5 19L19 5" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>'],
    book: [24, '<path d="M11 5Q6 2 1 4V20Q6 18 11 21ZM13 5Q18 2 23 4V20Q18 18 13 21Z"/>'],
    tactic: [23, '<path d="M13 1H21L13 10H20L4 23L9 14H2Z"/>'],
    mistake: [16, questionMark],
    inaccuracy: [23, questionMark + '<path d="M17 1h5l-.6 14h-3.8z"/><circle cx="19.5" cy="20" r="2.5"/>'],
    blunder: [31, questionMark + '<g transform="translate(15 0)">' + questionMark + '</g>'],
  };

  // Center on the drawing bounds instead of the browser's text baseline.
  function glyphHtml(tag, size='1em') {
    if (!judgmentIcons[tag]) return '';
    const [width,marks]=judgmentIcons[tag];
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${width} 24" preserveAspectRatio="xMidYMid meet" style="display:block;flex:none" fill="currentColor" aria-label="${TAG_LABEL[tag]}">${marks}</svg>`;
  }

  const positive = ['brilliant','tactic','great','best','good','book'];
  const categories = [...positive,'inaccuracy','mistake','miss','blunder'];
  // Older recordings and preferences may still contain the retired grade.
  const normalizeTag=tag=>tag==='excellent' ? 'good' : tag;
  const hiddenTags=tags=>new Set(Array.isArray(tags) ? tags.map(normalizeTag) : []);
  return {normalizeTag,hiddenTags,TAG_COLOR,TAG_SYMBOL,TAG_LABEL,judgmentIcons,glyphHtml,positive,categories};
})();
