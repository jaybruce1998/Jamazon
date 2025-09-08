// This script runs on the AOD page AFTER the tab's 'complete' event.
// Amazon's AOD content is injected dynamically, so we wait for the correct nodes to exist.

(async () => {
  // Wait for a selector to appear with a timeout
  function waitForSelector(selector, { timeout = 15000, interval = 150 } = {}) {
    return new Promise((resolve, reject) => {
      const start = performance.now();

      const check = () => {
        const el = document.querySelector(selector);
        if (el) return resolve(el);
        if (performance.now() - start > timeout) {
          return reject(new Error(`Timeout waiting for selector: ${selector}`));
        }
        setTimeout(check, interval);
      };
      check();
    });
  }

  // Ensure Amazon's dynamic AOD container is there
  try {
    // The AOD container usually uses #aod-offer-list or .aod-offer-list
    await waitForSelector("#aod-total-offer-count");

    // Small extra wait to allow nested nodes to settle (safety)
    await new Promise(r => setTimeout(r, 250));

    // Use your original scraping logic with slight hardening
    const data = [...document.getElementsByClassName("aod-information-block")].map(v => {
      const divs = [...v.getElementsByTagName("div")].filter(e =>
        e.id === "aod-offer-price" ||
        e.id === "aod-offer-shipsFrom" ||
        e.id === "aod-offer-soldBy"
      );

      const priceSpans = divs[0]?.querySelectorAll("span, a") || [];
      const shipsFromSpans = divs[1]?.querySelectorAll("span, a") || [];
      const soldBySpans = divs[2]?.querySelectorAll("span, a") || [];

      const price = priceSpans[0]?.getElementsByClassName("aok-offscreen")[0]?.innerHTML ?? "";
      const shipsFrom = [...shipsFromSpans].map(x => x.innerHTML).join("") ?? "";
      const soldBy = [...soldBySpans].slice(0, 2).map(x => x.innerHTML).join(" ") ?? "";

      return [price, shipsFrom, soldBy];
    });

    // Extract the buybox string we appended in the query param earlier
    const params = new URLSearchParams(window.location.search);
    const buybox = params.get("buybox") || "";

    // Rewrite page with simple results table
    document.documentElement.innerHTML = `
      <head>
        <meta charset="utf-8">
        <title>AOD Offers</title>
        <style>
          body { font-family: system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell, Noto Sans, sans-serif; padding: 24px; }
          h1 { margin-bottom: 4px; }
          .sub { color: #555; margin-bottom: 16px; word-break: break-word; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border: 1px solid #000; padding: 8px; text-align: left; vertical-align: top; }
          th { background: #f6f6f6; }
        </style>
      </head>
      <body>
        <h1>Amazon AOD Offers</h1>
        <div class="sub"><strong>buybox:</strong> ${buybox}</div>
        <table id="aod-table">
          <thead>
            <tr><th>Price</th><th>Ships From</th><th>Sold By</th></tr>
          </thead>
          <tbody></tbody>
        </table>
      </body>
    `;

    const tbody = document.querySelector("#aod-table tbody");
    data.forEach(row => {
      const tr = document.createElement("tr");
      row.forEach(cell => {
        const td = document.createElement("td");
        // Strip any residual HTML entities that Amazon inserted
        const tmp = document.createElement("div");
        tmp.innerHTML = cell;
        td.textContent = tmp.textContent || "";
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  } catch (err) {
    // If something goes wrong, at least show a readable error screen.
    document.body.innerHTML = `
      <pre style="white-space: pre-wrap; font: 13px/1.4 monospace; padding: 16px;">
Failed to load AOD data.

${String(err && err.message ? err.message : err)}
      </pre>
    `;
  }
})();
