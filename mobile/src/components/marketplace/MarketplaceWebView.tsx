import type { ComponentPropsWithRef } from 'react';
import { WebView } from 'react-native-webview';
import { PUBLIC_MARKETPLACE_ORIGIN } from '@/features/property-details/contact-actions';

// Target the two website footer roots. Setting the CSS property directly works
// with the site's nonce-based stylesheet policy.
const hideWebsiteFooter = (guardProfileFooter: boolean) => `
  (function () {
    if (location.origin !== ${JSON.stringify(PUBLIC_MARKETPLACE_ORIGIN)} || window.gharSafarFooterObserver) return;
    var selector = 'footer.bg-ink-950, footer.bg-care-950';
    function hide(footer) {
      if (${guardProfileFooter} && footer.matches('footer.bg-ink-950')) {
        observer.observe(footer, { attributes: true, attributeFilter: ['style'] });
      }
      if (footer.style.getPropertyValue('display') !== 'none' ||
          footer.style.getPropertyPriority('display') !== 'important') {
        footer.style.setProperty('display', 'none', 'important');
      }
    }
    function hideExisting() {
      document.querySelectorAll(selector).forEach(hide);
    }
    var observer = new MutationObserver(function (records) {
      records.forEach(function (record) {
        if (record.type === 'attributes') {
          if (record.target.matches('footer.bg-ink-950')) hide(record.target);
          return;
        }
        record.addedNodes.forEach(function (node) {
          if (node.nodeType !== 1) return;
          if (node.matches(selector)) hide(node);
          node.querySelectorAll(selector).forEach(hide);
        });
      });
    });
    observer.observe(document, { childList: true, subtree: true });
    hideExisting();
    if (${guardProfileFooter}) window.addEventListener('pageshow', hideExisting);
    window.gharSafarFooterObserver = observer;
  })();
`;

export function MarketplaceWebView({
  guardProfileFooter = false,
  injectedJavaScriptBeforeContentLoaded,
  injectedJavaScript,
  ...props
}: ComponentPropsWithRef<typeof WebView<unknown>> & { guardProfileFooter?: boolean }) {
  const footerScript = hideWebsiteFooter(guardProfileFooter);
  return (
    <WebView<unknown>
      originWhitelist={[PUBLIC_MARKETPLACE_ORIGIN]}
      mixedContentMode="never"
      setSupportMultipleWindows={false}
      {...props}
      injectedJavaScriptBeforeContentLoaded={`${footerScript}\n${injectedJavaScriptBeforeContentLoaded ?? ''}\ntrue;`}
      injectedJavaScript={`${footerScript}\n${injectedJavaScript ?? ''}\ntrue;`}
    />
  );
}

export function parseWebDestination(value: string): URL | undefined {
  try {
    const url = new URL(value);
    return url.username || url.password ? undefined : url;
  } catch {
    return undefined;
  }
}
