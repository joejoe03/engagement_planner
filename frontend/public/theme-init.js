// Runs before the page paints: if the person chose light or dark earlier, apply it right away.
// With no saved choice nothing is set, and the stylesheet follows the system setting.
try {
  var saved = window.localStorage.getItem('theme')
  if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved)
} catch (error) {
  // Storage can be blocked (private windows, strict settings): the system setting is used.
}
