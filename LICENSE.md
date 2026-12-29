MIT License

Copyright (c) 2026 Emre Aksu and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## Third-Party Licenses & Notices

PulseTA incorporates or loads the following third-party open-source packages and assets. Full upstream license texts are included inside each package distribution (and linked below).

### Runtime Dependencies

| Package | Version | License | Copyright / Author | Source |
| :--- | :--- | :--- | :--- | :--- |
| `lightweight-charts` | 5.4.0 | Apache-2.0 | TradingView, Inc. | https://github.com/tradingview/lightweight-charts |
| `fancy-canvas` | 2.1.0 | MIT | TradingView (`smakarov@tradingview.com`) | Included with `lightweight-charts` |
| `lucide-react` | 0.511.0 | ISC (portions MIT) | Lucide Contributors 2022; portions held by Cole Bemis 2013–2022 as part of Feather (MIT) | https://github.com/lucide-icons/lucide |
| `react` | 19.3.1 | MIT | Meta Platforms, Inc. and affiliates | https://github.com/react/react |
| `react-dom` | 19.3.1 | MIT | Meta Platforms, Inc. and affiliates | https://github.com/react/react |
| `scheduler` | (with `react-dom`) | MIT | Meta Platforms, Inc. and affiliates | https://github.com/react/react |

### Development & Build Dependencies

| Package | Version | License | Copyright / Author | Source |
| :--- | :--- | :--- | :--- | :--- |
| `vite` | 6.4.6 | MIT | VoidZero Inc. and Vite contributors | https://github.com/vitejs/vite |
| `@vitejs/plugin-react` | 4.7.0 | MIT | Yuxi (Evan) You and Vite contributors | https://github.com/vitejs/vite-plugin-react |
| `tailwindcss` | 4.3.5 | MIT | Tailwind Labs, Inc. | https://github.com/tailwindlabs/tailwindcss |
| `@tailwindcss/vite` | 4.3.5 | MIT | Tailwind Labs, Inc. | https://github.com/tailwindlabs/tailwindcss |
| `typescript` | 5.9.3 | Apache-2.0 | Microsoft Corp. | https://github.com/microsoft/TypeScript |
| `@types/node` | 22.20.8 | MIT | DefinitelyTyped contributors | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `@types/react` | 19.3.4 | MIT | DefinitelyTyped contributors | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `@types/react-dom` | 19.3.0 | MIT | DefinitelyTyped contributors | https://github.com/DefinitelyTyped/DefinitelyTyped |

### Fonts (Externally Loaded via Google Fonts)

| Font | License | Source |
| :--- | :--- | :--- |
| Inter | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Inter |
| JetBrains Mono | SIL Open Font License 1.1 | https://fonts.google.com/specimen/JetBrains+Mono |

### Additional Notices

- **Apache License 2.0:** `http://www.apache.org/licenses/LICENSE-2.0` (applies to `lightweight-charts` and `typescript`).
- **ISC License:** `lucide-react` permits use, copy, modification, and distribution provided its copyright and permission notices appear in all copies, without warranty.
- **Market Data:** Live quotes, historical bars, trending symbols, company profiles, and financial statements are fetched from Yahoo Finance (and Stooq fallback when available). PulseTA is not affiliated with, endorsed by, or sponsored by Yahoo Finance or TradingView.
- **Standalone Company Bios:** In single-file standalone mode, company/fund overview excerpts may be fetched directly from Wikipedia’s MediaWiki API and attributed with a link to the source article under the Creative Commons Attribution-ShareAlike 4.0 License (CC BY-SA 4.0).

