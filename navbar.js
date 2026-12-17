/* ============================================================
   CodeVent Labs navbar behaviour for the Study Planner.

   1. Add the blue pill style after the page scrolls.
   2. Keep --cvl-nav-h equal to the real bar height, so the app
      always starts just below the bar on every screen size.
   ============================================================ */

(function () {
    const navbar = document.getElementById('cvlNavbar');
    if (!navbar) return;

    function updateScrolled() {
        navbar.classList.toggle('scrolled', window.scrollY > 50);
    }

    updateScrolled();
    window.addEventListener('scroll', updateScrolled, { passive: true });

    function fitOffset() {
        // The scrolled bar is smaller, so only measure the top state.
        if (navbar.classList.contains('scrolled')) return;
        const height = navbar.offsetHeight;
        if (height > 0) {
            document.documentElement.style.setProperty('--cvl-nav-h', height + 'px');
        }
    }

    fitOffset();
    window.addEventListener('load', fitOffset);
    window.addEventListener('resize', fitOffset);

    // Also follow the bar when a logo finishes loading or text wraps.
    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(fitOffset).observe(navbar);
    }
})();
