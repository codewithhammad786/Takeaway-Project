// Cookie choice for the Google advertising tag. The tag itself is in each page's <head> and starts
// with every kind of storage denied (Google Consent Mode); this file asks the visitor once, remembers the
// answer in this browser, and tells Google. Ordering works exactly the same whichever they choose.
(function () {
  var KEY = 'bunndough_cookie_consent';
  var GRANTED = { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' };
  var DENIED = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' };

  function read() {
    try {
      return localStorage.getItem(KEY);
    } catch (e) {
      return null;
    }
  }

  function choose(value) {
    try {
      localStorage.setItem(KEY, value);
    } catch (e) {
      // not remembered, the banner will simply ask again next visit
    }
    if (typeof gtag === 'function') gtag('consent', 'update', value === 'granted' ? GRANTED : DENIED);
    var banner = document.getElementById('cookie-banner');
    if (banner) banner.remove();
  }

  function showBanner() {
    if (document.getElementById('cookie-banner')) return;
    var banner = document.createElement('div');
    banner.id = 'cookie-banner';
    banner.className = 'cookie-banner';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-label', 'Cookie choices');
    banner.innerHTML =
      '<p>We use cookies from Google to measure how well our ads work. Ordering works the same whichever you choose.</p>' +
      '<div class="cookie-banner-actions">' +
      '<button type="button" class="btn btn-outline" data-cookie="denied">Decline</button>' +
      '<button type="button" class="btn btn-primary" data-cookie="granted">Accept</button>' +
      '</div>';
    banner.addEventListener('click', function (e) {
      var value = e.target.getAttribute && e.target.getAttribute('data-cookie');
      if (value) choose(value);
    });
    document.body.appendChild(banner);
  }

  // A visitor can change their mind at any time from the footer.
  function addFooterLink() {
    var host = document.querySelector('.footer-bottom-inner');
    if (!host || document.getElementById('cookie-settings-link')) return;
    var link = document.createElement('button');
    link.type = 'button';
    link.id = 'cookie-settings-link';
    link.className = 'cookie-settings-link';
    link.textContent = 'Cookie settings';
    link.addEventListener('click', showBanner);
    host.appendChild(link);
  }

  function init() {
    if (!read()) showBanner();
    addFooterLink();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
