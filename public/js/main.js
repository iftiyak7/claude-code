/* Jashore360 app: loads every module, then starts them in order. Strings are written in Bangla and wrapped in T(). */
import { init as init_util } from './util.js';
import { init as init_data } from './data.js';
import { init as init_pages } from './pages.js';
import { init as init_page_classifieds } from './page_classifieds.js';
import { init as init_page_account } from './page_account.js';
import { init as init_page_post } from './page_post.js';
import { init as init_router } from './router.js';
import { init as init_events } from './events.js';
import { init as init_boot } from './boot.js';
import './components.js';
import './ads.js';
import './search.js';
import './sheets.js';
import './gates.js';

// The web fonts are fetched only once the page has finished loading: the phone's own font shows until then, and the app's
// loading line (which waits for every file) is not held up by a font server far away.
const FONTS = 'https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
const addFonts = () => {
  if (document.getElementById('fonts')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = FONTS; l.id = 'fonts';
  document.head.append(l);
};
if (document.readyState === 'complete') addFonts(); else addEventListener('load', () => setTimeout(addFonts, 0), { once: true });

init_util();
init_data();
init_pages();
init_page_classifieds();
init_page_account();
init_page_post();
init_router();
init_events();
init_boot();
