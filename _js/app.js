(function () {
  'use strict';

  var prefersReducedMotion =
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Typing Text */
  function TxtRotate(el, toRotate, period) {
    this.toRotate = toRotate;
    this.el = el;
    this.loopNum = 0;
    this.period = parseInt(period, 10) || 2200;
    this.txt = '';
    this.isDeleting = false;
    this.tick();
  }

  TxtRotate.prototype.tick = function () {
    var i = this.loopNum % this.toRotate.length;
    var fullTxt = this.toRotate[i];

    this.txt = this.isDeleting
      ? fullTxt.substring(0, this.txt.length - 1)
      : fullTxt.substring(0, this.txt.length + 1);

    this.el.innerHTML = '<span class="wrap">' + this.txt + '</span>';

    var that = this;
    var delta = 140 - Math.random() * 60;
    if (this.isDeleting) delta /= 3.5;

    if (!this.isDeleting && this.txt === fullTxt) {
      delta = this.period;
      this.isDeleting = true;
    } else if (this.isDeleting && this.txt === '') {
      this.isDeleting = false;
      this.loopNum++;
      delta = 400;
    }

    setTimeout(function () {
      that.tick();
    }, delta);
  };

  /* Mobile menu toggle */
  function initMenu() {
    var toggle = document.getElementById('menu-toggle');
    var nav = document.getElementById('main-nav');
    if (!toggle || !nav) return;

    function setOpen(open) {
      nav.classList.toggle('is-open', open);
      toggle.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(!nav.classList.contains('is-open'));
    });

    nav.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        setOpen(false);
      });
    });

    document.addEventListener('click', function (e) {
      if (
        nav.classList.contains('is-open') &&
        !nav.contains(e.target) &&
        !toggle.contains(e.target)
      ) {
        setOpen(false);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) {
        setOpen(false);
      }
    });
  }

  /* Active section highlight in navbar */
  function initScrollSpy() {
    var navLinks = Array.prototype.slice.call(
      document.querySelectorAll('#main-nav a[href^="/#"]')
    );
    if (!navLinks.length) return;

    var sections = navLinks
      .map(function (link) {
        var id = link.getAttribute('href').replace('/#', '');
        var el = document.getElementById(id);
        return el ? { id: id, el: el, link: link } : null;
      })
      .filter(Boolean);

    if (!sections.length) {
      if (window.location.pathname.indexOf('/research') === 0) {
        navLinks.forEach(function (l) {
          l.classList.toggle('active', l.getAttribute('href') === '/#research');
        });
      }
      return;
    }

    function updateActive() {
      var scrollPos = window.scrollY || document.documentElement.scrollTop || 0;
      var atBottom =
        window.innerHeight + scrollPos >=
        document.documentElement.scrollHeight - 24;

      var active = sections[0];
      if (atBottom) {
        active = sections[sections.length - 1];
      } else {
        for (var i = 0; i < sections.length; i++) {
          if (sections[i].el.getBoundingClientRect().top <= 180) {
            active = sections[i];
          }
        }
      }

      navLinks.forEach(function (l) {
        l.classList.toggle('active', l === active.link);
      });
    }

    window.addEventListener('scroll', updateActive, { passive: true });
    window.addEventListener('resize', updateActive, { passive: true });
    updateActive();
  }

  /* Scroll reading progress bar */
  function initProgress() {
    var bar = document.getElementById('scroll-progress');
    if (!bar) return;

    function updateBar() {
      var de = document.documentElement;
      var max = de.scrollHeight - de.clientHeight;
      var current = window.scrollY || de.scrollTop || 0;
      var pct = max > 0 ? Math.min(1, Math.max(0, current / max)) : 0;
      bar.style.width = pct * 100 + '%';
    }

    window.addEventListener('scroll', updateBar, { passive: true });
    window.addEventListener('resize', updateBar, { passive: true });
    updateBar();
  }

  /* Copy text helper */
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch (e) {}
      document.body.removeChild(ta);
      resolve();
    });
  }

  /* Copy Email buttons */
  function initCopyEmail() {
    document.querySelectorAll('[data-copy-email]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var email = btn.getAttribute('data-copy-email');
        var label = btn.querySelector('.copy-label');
        copyText(email).then(function () {
          btn.classList.add('is-copied');
          if (label) label.textContent = 'Copied!';
          setTimeout(function () {
            btn.classList.remove('is-copied');
            if (label) label.textContent = 'Copy Email';
          }, 2000);
        });
      });
    });
  }

  /* Research article enhancements: Copy buttons, responsive tables & sticky TOC */
  function initResearchEnhancements() {
    var prose = document.querySelector('.research-prose, .writeup-prose');
    if (!prose) return;

    prose.querySelectorAll('pre').forEach(function (pre) {
      var wrapper = document.createElement('div');
      wrapper.className = 'code-block-wrap';
      pre.parentNode.insertBefore(wrapper, pre);
      wrapper.appendChild(pre);

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'code-copy-btn';
      btn.textContent = 'Copy';
      btn.addEventListener('click', function () {
        var code = pre.querySelector('code');
        var text = (code ? code.textContent : pre.textContent).trim();
        copyText(text).then(function () {
          btn.textContent = 'Copied';
          btn.classList.add('is-copied');
          setTimeout(function () {
            btn.textContent = 'Copy';
            btn.classList.remove('is-copied');
          }, 1800);
        });
      });
      wrapper.appendChild(btn);
    });

    prose.querySelectorAll('table').forEach(function (table) {
      if (table.parentNode.classList.contains('table-wrap')) return;
      var wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
    });

    var lightbox = document.getElementById('lightbox');
    var lbImg = document.getElementById('lightbox-img');
    var lbCaption = document.getElementById('lightbox-caption');
    var lbClose = lightbox ? lightbox.querySelector('.lightbox-close') : null;

    prose.querySelectorAll('img').forEach(function (img) {
      img.setAttribute('loading', 'lazy');
      if (!lightbox || !lbImg) return;
      img.classList.add('zoomable-img');
      img.addEventListener('click', function () {
        lbImg.src = img.src;
        lbImg.alt = img.alt || '';
        var fig = img.closest('figure');
        var cap = fig ? fig.querySelector('figcaption') : null;
        if (lbCaption) lbCaption.textContent = (cap ? cap.textContent : img.alt) || '';
        lightbox.hidden = false;
        document.body.style.overflow = 'hidden';
      });
    });

    if (lightbox) {
      function closeLightbox() {
        lightbox.hidden = true;
        document.body.style.overflow = '';
      }
      if (lbClose) lbClose.addEventListener('click', closeLightbox);
      lightbox.addEventListener('click', function (e) {
        if (e.target === lightbox) closeLightbox();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !lightbox.hidden) closeLightbox();
      });
    }

    var tocList = document.getElementById('research-toc-list');
    if (tocList) {
      var headings = Array.prototype.slice.call(prose.querySelectorAll('h2'));
      var tocItems = [];
      headings.forEach(function (h, idx) {
        if (!h.id) {
          var slug = h.textContent
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
          h.id = slug || 'section-' + idx;
        }
        var a = document.createElement('a');
        a.href = '#' + h.id;
        a.textContent = h.textContent;
        tocList.appendChild(a);
        tocItems.push({ el: h, link: a });
      });

      if (tocItems.length) {
        function updateToc() {
          var scrollPos = window.scrollY || document.documentElement.scrollTop || 0;
          var atBottom =
            window.innerHeight + scrollPos >=
            document.documentElement.scrollHeight - 24;
          var active = atBottom ? tocItems[tocItems.length - 1] : tocItems[0];
          if (!atBottom) {
            for (var i = 0; i < tocItems.length; i++) {
              if (tocItems[i].el.getBoundingClientRect().top <= 160) {
                active = tocItems[i];
              }
            }
          }
          tocItems.forEach(function (item) {
            item.link.classList.toggle('active', item === active);
          });
        }
        window.addEventListener('scroll', updateToc, { passive: true });
        window.addEventListener('resize', updateToc, { passive: true });
        window.addEventListener('hashchange', updateToc);
        updateToc();
      }
    }
  }

  function init() {
    initMenu();
    initProgress();
    initScrollSpy();
    initCopyEmail();
    initResearchEnhancements();

    /* Particles on landing hero */
    if (
      !prefersReducedMotion &&
      document.getElementById('landing') &&
      typeof window.particlesJS === 'function'
    ) {
      window.particlesJS.load('landing', '/assets/particles.json', function () {});
    }

    /* Typing text rotation */
    var rotateEl = document.getElementById('txt-rotate');
    if (rotateEl && !prefersReducedMotion) {
      try {
        var toRotate = JSON.parse(rotateEl.getAttribute('data-rotate'));
        var period = rotateEl.getAttribute('data-period');
        if (Array.isArray(toRotate) && toRotate.length) {
          setTimeout(function () {
            new TxtRotate(rotateEl, toRotate, period);
          }, 600);
        }
      } catch (e) {}
    }

    /* AOS animations */
    if (window.AOS && typeof window.AOS.init === 'function') {
      window.AOS.init({
        disable: function () {
          return prefersReducedMotion || window.innerWidth < 768;
        },
        offset: 120,
        duration: 500,
        easing: 'ease-out',
        delay: 50,
        once: true
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
