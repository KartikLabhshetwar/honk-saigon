(function () {
  var KEY = 'honk-saigon-consent';
  var choice = '';
  try {
    choice = localStorage.getItem(KEY) || '';
  } catch (e) {}
  if (!choice && navigator.globalPrivacyControl) choice = 'no';

  function add(src, attributes) {
    var script = document.createElement('script');
    script.async = true;
    for (var name in attributes) script.setAttribute(name, attributes[name]);
    script.src = src;
    document.head.appendChild(script);
  }

  function track() {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () {
      window.dataLayer.push(arguments);
    };
    window.gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
    window.gtag('js', new Date());
    add('https://www.googletagmanager.com/gtm.js?id=GTM-WZXMCXQF');
    window.clarity = window.clarity || function () {
      (window.clarity.q = window.clarity.q || []).push(arguments);
    };
    window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
    add('https://www.clarity.ms/tag/zx2kx0g75g');
    add('https://databull-analytics.kartik-labhshetwar.workers.dev/js/script.js', { 'data-website-id': 'dc_ju837pxjra1ccy', 'data-domain': 'honksaigon.fun' });
  }

  function wipe() {
    document.cookie.split(';').forEach(function (pair) {
      var name = pair.split('=')[0].trim();
      if (!name) return;
      ['', '; domain=' + location.hostname, '; domain=.honksaigon.fun'].forEach(function (domain) {
        document.cookie = name + '=; path=/; max-age=0' + domain;
      });
    });
  }

  function show() {
    document.querySelectorAll('button[data-consent][aria-pressed]').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-consent') === choice));
    });
    if (choice) document.querySelectorAll('.ask').forEach(function (box) { box.remove(); });
  }

  function question() {
    return choice ? '' : '<aside class="ask" aria-label="Cookies"><p>May Google, Microsoft Clarity and Databull set cookies to record how you use this site? The game works the same without them. <a href="/privacy/" target="_blank" rel="noopener">Privacy</a></p><div><button type="button" data-consent="no">No</button><button type="button" data-consent="yes">Yes</button></div></aside>';
  }

  document.addEventListener('click', function (event) {
    var button = event.target.closest && event.target.closest('[data-consent]');
    if (!button) return;
    var before = choice;
    choice = button.getAttribute('data-consent');
    try {
      localStorage.setItem(KEY, choice);
    } catch (e) {}
    show();
    if (choice === before) return;
    if (choice === 'yes') track();
    else if (before === 'yes') {
      wipe();
      location.reload();
    }
  });

  window.consent = { question: question };
  if (choice === 'yes') track();
  else wipe();
  show();
  if (document.querySelector('[data-asks]')) document.body.insertAdjacentHTML('beforeend', question());
})();
