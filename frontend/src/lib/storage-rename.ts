/**
 * Inline script the root layout runs before any store reads the browser's saved
 * values: moves them from the former "monize" names to "pryvanta".
 */
export const STORAGE_RENAME_SCRIPT = String.raw`
// Moves what the browser saved under the former "monize" names to "pryvanta",
// once, before any store reads it. A value already saved under the new name wins.
(function () {
  var OLD = /^monize([-:._])/;

  function move(storage) {
    var keys = [];
    for (var i = 0; i < storage.length; i++) keys.push(storage.key(i));
    keys.forEach(function (key) {
      if (!OLD.test(key)) return;
      var next = key.replace(OLD, 'pryvanta$1');
      try {
        if (storage.getItem(next) === null) storage.setItem(next, storage.getItem(key));
        storage.removeItem(key);
      } catch {
        // Full or blocked storage: the old value stays where it is.
      }
    });
  }

  ['localStorage', 'sessionStorage'].forEach(function (name) {
    try {
      move(window[name]);
    } catch {
      // Storage can be unavailable altogether in a private window.
    }
  });

  var cookies = document.cookie ? document.cookie.split('; ') : [];
  var names = cookies.map(function (entry) {
    return entry.split('=')[0];
  });
  cookies.forEach(function (entry) {
    var name = entry.split('=')[0];
    if (!OLD.test(name)) return;
    var next = name.replace(OLD, 'pryvanta$1');
    if (names.indexOf(next) === -1) {
      document.cookie =
        next + entry.slice(name.length) + '; Path=/; Max-Age=31536000; SameSite=Lax';
    }
    document.cookie = name + '=; Path=/; Max-Age=0; SameSite=Lax';
  });
})();
`;
