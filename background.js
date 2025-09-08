// Utility: run a function in the active tab and get its return value
async function runInActiveTab(fn, args = []) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) throw new Error("No active tab.");
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: fn,
    args
  });
  return { tab, result };
}

// Runs in the product page to extract ASIN + buybox string
function extractProductInfo() {
  const href = window.location.href;

  // Try several patterns for ASIN
  const getASIN = () => {
    // /dp/ASIN
    const dpIdx = href.indexOf("/dp/");
    if (dpIdx !== -1) {
      const start = dpIdx + 4;
      // Stop at next slash or question mark or end
      const rest = href.slice(start);
      const endSlash = rest.indexOf("/");
      const endQ = rest.indexOf("?");
      let end = rest.length;
      if (endSlash !== -1) end = Math.min(end, endSlash);
      if (endQ !== -1) end = Math.min(end, endQ);
      return rest.slice(0, end);
    }
    // /gp/product/ASIN
    const gpIdx = href.indexOf("/gp/product/");
    if (gpIdx !== -1) {
      const start = gpIdx + "/gp/product/".length;
      const rest = href.slice(start);
      const endSlash = rest.indexOf("/");
      const endQ = rest.indexOf("?");
      let end = rest.length;
      if (endSlash !== -1) end = Math.min(end, endSlash);
      if (endQ !== -1) end = Math.min(end, endQ);
      return rest.slice(0, end);
    }
    // data-asin on page (fallback)
    const el = document.querySelector("[data-asin]");
    if (el && el.getAttribute("data-asin")) return el.getAttribute("data-asin");
    return null;
  };

  const asin = getASIN();

  // Build "buybox" string from the formatsRow (like user’s snippet)
  // If missing, fall back to empty string (extension still works).
  let buybox = "";
  try {
    buybox = [...document.getElementsByClassName("formatsRow")]
      .map(v =>
        [...v.querySelectorAll("[aria-label]")]
          .map(x => x.innerHTML.trim())
          .join("-")
      )
      .join();
  } catch (e) {
    buybox = "";
  }

  return { asin, buybox };
}

chrome.action.onClicked.addListener(async () => {
  try {
    // 1) Extract ASIN + buybox from current product page
    const { tab, result } = await runInActiveTab(extractProductInfo);
    const { asin, buybox } = result || {};
    if (!asin) {
      throw new Error("Could not determine ASIN on this page.");
    }

    // 2) Build the AOD URL
    const filters = encodeURIComponent(
      JSON.stringify({ all: true, primeEligible: true, new: true })
    );
    const aodUrl =
      `https://www.amazon.com/gp/product/ajax/aodAjaxMain/ref=aod_f_new` +
      `?asin=${encodeURIComponent(asin)}` +
      `&pc=dp&pageno=1` +
      `&filters=${encodeURIComponent(filters)}` +
      `&isonlyrenderofferlist=true` +
      `&buybox=${encodeURIComponent(buybox)}`;

    // 3) Navigate the tab to the AOD page
    await chrome.tabs.update(tab.id, { url: aodUrl });

    // 4) Wait for the AOD page to be fully loaded *and* rendered.
    //    Amazon populates the AOD content dynamically, so "complete" may not be enough.
    //    We'll listen for 'complete' then inject a script that actively waits for the
    //    necessary selectors to appear before transforming the page.
    const onUpdated = async (updatedTabId, info, updatedTab) => {
      if (updatedTabId !== tab.id) return;
      if (info.status !== "complete") return;
      if (!updatedTab.url) return;

      const isAOD =
        updatedTab.url.includes("/aodAjaxMain") ||
        updatedTab.url.includes("isonlyrenderofferlist=true");

      if (!isAOD) return;

      // Remove listener immediately to avoid duplicates
      chrome.tabs.onUpdated.removeListener(onUpdated);

      // 5) Inject scraper after load completion; scraper will wait for DOM to be ready.
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["scraper.js"]
      });
    };

    chrome.tabs.onUpdated.addListener(onUpdated);
  } catch (err) {
    console.error(err);
    // Optional: toast/notification could be added here
  }
});
