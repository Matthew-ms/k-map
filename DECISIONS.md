# Decisions

One line per decision and why.

- 2026-11-08 Manekineko PDFs: no script, robot browser or "open all" button fetches them — robots.txt closes that folder to automated visitors; the owner clicks each link and a script handles the files afterwards.
- 2026-11-08 Hand-entered shops keep the live price link, with `manual.source` as the one typed from — when the two differ the sheet was replaced, and the crawl warns.
- 2026-11-08 Moving PDFs from Downloads needs an exact listed name, a PDF header and a file under 30 days old — names like "最終.pdf" are generic and Downloads holds the owner's other PDFs.
- 2026-11-01 Big Echo: skip 30分 tables marked 限定 or 学生パスポート — the name becomes "30分", so a conditional price would show as everyone's price.
- 2026-11-01 Big Echo: take the time from a table's first row only for 30分 tables, and only when the row starts with it — elsewhere it was an entry window or a special plan ("受付時間10:00～11:59", "♪昼3時間パック♪").
- 2026-11-01 Big Echo: a page whose 祝前日 sits in both day columns (石橋店), or Sunday in both and Friday in neither (札幌山鼻店 nights), is kept as written — the contradiction is the shop's, and guessing a side would be inventing.
- 2026-11-01 Big Echo: days-in-heading tables are read only for 30分 prices, and only when every column is a drink plan or there is one column — the pack and free-time tables in that layout carry their own conditions (受付終了, 学生のみ, two time ranges) and stay skipped.
- 2026-11-01 Big Echo: shops that list only 会員 prices are shown with them (owner's choice) — nothing is invented; 一般 simply has no price there, like Manekineko's missing types.
- 2026-11-01 Big Echo: "会員 + ¥50" written in words (水戸, 鉾田, 那珂, 水戸駅南口) is not turned into a 一般 price — it would be a calculated number, not one on the page.
- 2026-11-01 Big Echo: when a note spares only some days ("月～金/学生・シニア料金 土日祝/学生料金はドリンクバー付"), seniors keep +1D on weekdays — it overstates their price, never understates it.
- 2026-11-09 Hand-entered prices: a slot with nothing in the other column doesn't run on those days (`weekday_not`) — showing the weekday price on a weekend is a price the sheet never gave.
- 2026-11-09 Manekineko: small print like "金・祝前は表記より30分＋110円" stays as the sheet's words (owner's choice) — a calculated number is not one on the page, so those days don't rank.
- 2026-11-09 Manekineko: sheets with no 一般 column, only "+330円 / +550円" for non-members, keep that in the notes (owner's choice) — same reason as Big Echo's "会員 + ¥50".
- 2026-11-09 Manekineko: a plain printed 0円 stays 0; a 0円 with a condition (3 hours, 2-hour minimum, app members) is text, so it can't rank as free (owner's choice).
- 2026-11-09 Manekineko: 一般 columns labelled with a solo price are entered as 一般 with a note (owner's choice).
- 2026-11-21 Weekly crawl: a shop page the site refuses keeps last run's record (up to 28 days old; more than 10% refused still fails) — Jankara turned away 2 of ~1,000 requests from GitHub's servers and that blocked two whole weeks of updates, Big Echo included; last week's real price with its date is not a guess (owner's OK).
- 2026-11-21 Crawler retries 403/429/server errors twice, waiting Retry-After or 60 s, and stops asking a site after 5 refused pages in a row — the old single 9 s retry was too quick for a rate limit, and a site refusing everything would otherwise run past the job's 60-minute limit.
- 2026-11-21 Big Echo: a table whose first row names a pack ("ドリンクバー付き3Hパック") is a pack with that many hours, even under a 30分 heading — 白河店's 3H/5H packs showed as 1,160–3,400円 30-minute prices; ~20 more tables stored as フリータイム were really 3/4/6時間パック.
- 2026-11-21 Big Echo: a table's own "ドリンクバー付/込/無料" beats the standard footnote "※1ドリンクオーダー制とは…", unless the notes say only 一般 orders one — the footnote explains the rule on every page, it doesn't put this table under it.
- 2026-11-21 Jankara: of a page's date tabs ("12/3までの料金" / "12/4〜12/18の料金") only the one it opens on is read — the site shows that one first and loads later ones on tap; reading all of them doubled the rows, and the app keeps the last row per slot, so later prices would have shown early.
- 2026-11-22 Opening a shop card zooms the map to it (zoom 17, large pin on top of clusters) whether or not it's chosen for the plan; redrawing the same card doesn't move the map — the owner wants to see where a shop is as soon as they look at it.
- 2026-11-22 A shop outside the searched area: the map goes there and このエリアで検索 appears, the comparison keeps its shops (owner's choice) — the compare list changes only when the user asks.
- 2026-11-22 Search covers all shops in Japan (name, chain, address), not only the searched area; no reading/romaji index — the data has none, and kanji place names and addresses already find shops.
- 2026-11-22 Header logo hidden on phones ≤420 px — the new search button cut English "Filter" to "Fil…".
- 2026-11-25 Phone sheets resize by dragging a grip (free, 25–78%) or tapping it (35/55/78%); every sheet but search, one shared size saved on the device (owner's choice) — the owner wants to read the map while the comparison is open; the search sheet stays full so its box sits above the keyboard.
- 2026-11-25 The saved sheet size is a ceiling, not a height — as a height it left a blank strip under the plan and filter sheets.
- 2026-11-25 Under half height the comparison's controls scroll away with the list — pinned, their ~250 px filled the small sheet and hid every shop.
- 2026-12-07 Limited-time prices: a price row may carry `dates` ("2026-12-18~2027-01-03", open ends allowed); on a day any dated row covers only dated rows count, otherwise only undated ones — so the normal table returns by itself when the period ends, with no clean-up step.
- 2026-12-07 Jankara date tabs: all tabs are read again, each with its dates; the "12/17まで" tab stays undated, the normal price (owner's choice) — the strict reading would leave no price between the period's end and the next Monday crawl. Replaces the 2026-11-21 "only the open tab" rule, which came from rows having no dates.
- 2026-12-07 Jankara 金日祝祝前 (no 土) is read literally: Saturday has no price for that slot, like 日祝 — the site wrote it, and the same shops' 30分 rows say 金土日祝祝前, so it isn't a typo we can assume.
- 2026-12-07 Jankara: a price row with an empty day cell is skipped and logged, not the whole shop — the empty cell is the site's slip; guessing its days would be inventing.
- 2026-12-07 Big Echo: a page saying "M/D~M/D 特別料金" / "料金が…異なる場合" (in the price tab or the shop info) keeps its own tables only outside that period, and the card says "特別料金・店頭で確認" — those pages give no special prices.
- 2026-12-07 Big Echo: a year-end table the reader can't place empties the shop's prices — its normal tables would otherwise show on the special days.
- 2026-12-07 Drop check: shops that lost prices to a stated year-end period (special_period, or 年末年始 tables unread) don't count as lost — the guard is for site redesigns, and these would block every weekly run until January.
