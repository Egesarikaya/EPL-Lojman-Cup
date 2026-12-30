# EPL Lojman CUP — FPL Draft H2H Analytics

**League ID:** 29786  
**Source:** https://draft.premierleague.com/api/league/29786/details

A mobile-friendly Turkish-language fantasy league dashboard for the EPL Lojman CUP.
It fetches official FPL Draft league data via a read-only Netlify Function,
which avoids cross-origin (CORS) requests from the browser.

## Features

- Live official H2H rankings and gameweek results
- Win/draw/loss totals and last-five form
- 38-week match browser
- **xPts (all-play expected H2H points)**, fixture luck and xRank insights
- Head-to-head manager comparisons
- Fun stat-driven awards
- Mobile-responsive layout

## Deploy to Netlify (recommended)

1. Extract the ZIP and upload all extracted files as a **GitHub repository**.
2. In [Netlify](https://app.netlify.com), choose **Add new project → Import an existing project**, select the repository.
3. Publish directory: `public`; functions directory: `netlify/functions` (both read from `netlify.toml`). No build command or environment variables needed.
4. Deploy. Netlify will host both the static site and its server-side function.

**Important:** Drag-and-drop deployment of just the `public` folder will not deploy the API proxy function. Use Git-based deployment or the Netlify CLI.

## Test locally

Install the Netlify CLI (`npm install -g netlify-cli`) and run `netlify dev` in the project directory. The function calls the live FPL Draft API.

## Data and scoring

The Netlify Function fetches `league/{id}/details` and forwards only league name,
team names, official standings and H2H matches. No passwords, login tokens, or other credentials are used.

- H2H win: 3 league points; tie: 1; loss: 0.
- xPts = for each completed gameweek, the average H2H points earned against **all other** participating teams in the same week; summed over finished weeks.
- Fixture luck = real official H2H points minus xPts (positive = benefited relative to all-play expectation).

*This is an unofficial, noncommercial fan project. The underlying FPL Draft API is undocumented and may change.*

## Lig içi şaka kartı

Ana sayfada “Haftanın OÇ” bölümünde her zaman ve yalnızca **Anıl Özdemir — Uçankuşlarmartılar** gösterilir. Bilerek sabittir; Draft API verilerine göre değişmez. Bu kart istatistiksel bir sıralama değildir.


## Sürüm 3 – Rozetler ve Rekorlar

- Menü ve bölüm adı **Rozetler ve Rekorlar** olarak değiştirildi.
- 16 ayrı kategorinin **her birinde ilk 3** gerçek maç sonucuyla sıralanır (mevcut kategori için yeterli veri yoksa uyarı gösterilir).
- Haftalık skor rekorlarında aynı takım farklı haftalarda birden fazla sıra alabilir.
- "Şampiyon Katanı" geçmiş haftanın gerçek maç öncesi puan tablosunu kullanır; "Ezeli Derbi" karşılaşılan maç sayısına ve ortalama farka bakar.
- **Haftanın Orospu Çocuğu** ayrı ve tek adaylı sabit şaka kartı olarak kalır: Anıl Özdemir / Uçankuşlarmartılar.
- Güncelleme: GitHub'da `public/app.js`, `public/index.html`, `public/styles.css` dosyalarının üzerine yenilerini yükle ve Commit yap. Netlify GitHub'ı bağlıysa otomatik yeniden yayımlar.
