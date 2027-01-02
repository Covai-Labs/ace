# Changelog

## [1.34.0](https://github.com/Covai-Labs/ace/compare/v1.33.0...v1.34.0) (2027-01-02)


### Features

* request website access on demand for exports and transfers ([#321](https://github.com/Covai-Labs/ace/issues/321)) ([54cf91e](https://github.com/Covai-Labs/ace/commit/54cf91ecc10092093510fc55e8f57295245d7524))
* **transfer:** save conversations to Apple Notes ([#327](https://github.com/Covai-Labs/ace/issues/327)) ([d7cbd36](https://github.com/Covai-Labs/ace/commit/d7cbd36505bcf5d64e8019b9e205a1318ee78a24))


### Bug Fixes

* **context-menu:** show macOS modifier symbols in shortcut labels ([#323](https://github.com/Covai-Labs/ace/issues/323)) ([a672d72](https://github.com/Covai-Labs/ace/commit/a672d729c5c47cbb6b95543216f6c71197e8b531))
* **decant-core:** handle wrapped search links and indented code fences ([#333](https://github.com/Covai-Labs/ace/issues/333)) ([c3b564b](https://github.com/Covai-Labs/ace/commit/c3b564b3ee18f6278512c4a4552c9cfc58e36279))
* **decant-core:** resolve ChatGPT search result links ([#328](https://github.com/Covai-Labs/ace/issues/328)) ([2060b35](https://github.com/Covai-Labs/ace/commit/2060b357bcda35931f1f3b567aed54fa30aa0113))
* **popup:** open the Apple Notes guide from the setup hint ([#338](https://github.com/Covai-Labs/ace/issues/338)) ([112bf47](https://github.com/Covai-Labs/ace/commit/112bf47183a9769d27c827f52a16d0ccdfeff4c0))
* **transfer:** send note apps the Markdown export instead of the AI prompt ([#324](https://github.com/Covai-Labs/ace/issues/324)) ([dfc1824](https://github.com/Covai-Labs/ace/commit/dfc182466e24f85c0ad25a9b00a2c2e139747402))

## [1.33.0](https://github.com/Covai-Labs/ace/compare/v1.32.0...v1.33.0) (2026-12-30)


### Features

* add experimental Safari build for macOS ([#316](https://github.com/Covai-Labs/ace/issues/316)) ([db4d063](https://github.com/Covai-Labs/ace/commit/db4d0636f45b47a5fc20ac1b568c08deaf795ba4))
* add experimental Safari WXT build target ([#319](https://github.com/Covai-Labs/ace/issues/319)) ([6dc667e](https://github.com/Covai-Labs/ace/commit/6dc667e91a2e0cf6c20dc8ba3b831c813bdcf9a6))


### Bug Fixes

* **html:** keep escaped bracketed prose inline and wrap long URLs ([#318](https://github.com/Covai-Labs/ace/issues/318)) ([842c56d](https://github.com/Covai-Labs/ace/commit/842c56dc9cd8cf6494be9cb43dc87ee8cf78f92c))
* **preview:** initialize Open-WebUI JSON content on load ([#314](https://github.com/Covai-Labs/ace/issues/314)) ([#315](https://github.com/Covai-Labs/ace/issues/315)) ([02acd97](https://github.com/Covai-Labs/ace/commit/02acd97c4e17bd01bc78622b90caf66491542a35))

## [1.32.0](https://github.com/Covai-Labs/ace/compare/v1.31.0...v1.32.0) (2026-12-30)


### Features

* **chatgpt:** support Dec 2026 DOM and paginated API ([#290](https://github.com/Covai-Labs/ace/issues/290)) ([118eb0c](https://github.com/Covai-Labs/ace/commit/118eb0c8fe873010324ad21d94cf764ec58b043b))


### Bug Fixes

* **decant-core:** append Copilot API sources list and fallback ref IDs ([#304](https://github.com/Covai-Labs/ace/issues/304)) ([27488a7](https://github.com/Covai-Labs/ace/commit/27488a7ef39de832e9b64d6ef2f138dd2ebe9498))
* **decant-core:** compact Gemini Deep Research citations and escape table pipes ([#303](https://github.com/Covai-Labs/ace/issues/303)) ([9aa79ea](https://github.com/Covai-Labs/ace/commit/9aa79ea7ef9804da9dd4f800a8331930852a3859))
* **decant-core:** resolve consumer Copilot citations from sourceAttributions ([#306](https://github.com/Covai-Labs/ace/issues/306)) ([8e0213c](https://github.com/Covai-Labs/ace/commit/8e0213c480471da71b759a390b1a8f2605259557))
* **gemini:** normalize Steps, Callout, and Elicitations XML tags in API exports ([#293](https://github.com/Covai-Labs/ace/issues/293)) ([a4350fc](https://github.com/Covai-Labs/ace/commit/a4350fca65db2eb199830baf67001d820559e628))
* **markdown:** require message numbering when table of contents is enabled ([#309](https://github.com/Covai-Labs/ace/issues/309)) ([dd0706b](https://github.com/Covai-Labs/ace/commit/dd0706b3f14776e643583a7867839108b644368f))
* **popup:** prevent desktop popup collapse by scoping mobile styles to Android ([#308](https://github.com/Covai-Labs/ace/issues/308)) ([811ff8c](https://github.com/Covai-Labs/ace/commit/811ff8c8f0d7604844a7b78a5a63f1b27164c118))
* prevent duplicate content script injection and double downloads ([#311](https://github.com/Covai-Labs/ace/issues/311)) ([946aa6d](https://github.com/Covai-Labs/ace/commit/946aa6d5322149cfe253c47918aa1c3844513f0a))

## [1.31.0](https://github.com/Covai-Labs/ace/compare/v1.30.1...v1.31.0) (2026-12-21)


### Features

* **lumo,formatters:** use native JSON export and render metadata.Warning ([#285](https://github.com/Covai-Labs/ace/issues/285)) ([9573edd](https://github.com/Covai-Labs/ace/commit/9573edd57a4632676bf6f4a361401768232d5d18))
* **popup:** add rotating tips, guard parseCache during scan, decode space entities ([#286](https://github.com/Covai-Labs/ace/issues/286)) ([9b1faf4](https://github.com/Covai-Labs/ace/commit/9b1faf461aa40cbbf5d044407664b65dad1d638d))
* **popup:** add tip dismiss button, settings toggle, and store links ([#287](https://github.com/Covai-Labs/ace/issues/287)) ([1670962](https://github.com/Covai-Labs/ace/commit/1670962044be4c642f5d57c0e91b70dc918386dc))


### Bug Fixes

* **google-search-ai:** preserve turn order and use sidebar title ([#288](https://github.com/Covai-Labs/ace/issues/288)) ([c4d8cb9](https://github.com/Covai-Labs/ace/commit/c4d8cb96b42a575916efcc5f2b3edaf1f645301c))
* **lumo:** collect full virtualized message history and warn when incomplete ([#281](https://github.com/Covai-Labs/ace/issues/281)) ([e5c3d9e](https://github.com/Covai-Labs/ace/commit/e5c3d9e4971397e3460c0ea131c932d5fb058ce9))

## [1.30.1](https://github.com/Covai-Labs/ace/compare/v1.30.0...v1.30.1) (2026-12-14)


### Bug Fixes

* **copilot:** export full saved conversations with API and DOM fallback ([#273](https://github.com/Covai-Labs/ace/issues/273)) ([dd3cb0f](https://github.com/Covai-Labs/ace/commit/dd3cb0f1b9a2b2e394ab6f1661775b135ef5cdda))

## [1.30.0](https://github.com/Covai-Labs/ace/compare/v1.29.2...v1.30.0) (2026-12-12)


### Features

* **export:** support page breaks in DOC and PNG ([#266](https://github.com/Covai-Labs/ace/issues/266)) ([e01869d](https://github.com/Covai-Labs/ace/commit/e01869dc8c64ec0e73ce599d9004f9f4c7db87a9))
* **firefox:** add experimental Firefox for Android support ([#267](https://github.com/Covai-Labs/ace/issues/267)) ([5d56fc9](https://github.com/Covai-Labs/ace/commit/5d56fc9df61f506f1829083f6b981be695a1f5a8))
* **html:** remove forced Google Fonts import from HTML exports ([#258](https://github.com/Covai-Labs/ace/issues/258)) ([#263](https://github.com/Covai-Labs/ace/issues/263)) ([3123d6b](https://github.com/Covai-Labs/ace/commit/3123d6b9953610fbdf7e8aec8dc67d69237d4080))
* **markdown:** support page breaks per prompt ([#265](https://github.com/Covai-Labs/ace/issues/265)) ([7f6b2b7](https://github.com/Covai-Labs/ace/commit/7f6b2b7285dd2f1cf1665d6f26d157de625122d2))


### Bug Fixes

* **html:** preserve nested bullet and ordered lists in HTML/PDF exports ([#259](https://github.com/Covai-Labs/ace/issues/259)) ([#261](https://github.com/Covai-Labs/ace/issues/261)) ([ffaf840](https://github.com/Covai-Labs/ace/commit/ffaf8407971f41ec18cb0a4b488f8a5106571c9d))
* **popup:** trigger Android export download from popup and note experimental support ([#270](https://github.com/Covai-Labs/ace/issues/270)) ([df03bd4](https://github.com/Covai-Labs/ace/commit/df03bd42dcf8a57786883020bdd3b6f9b3e0d2ad))

## [1.29.2](https://github.com/Covai-Labs/ace/compare/v1.29.1...v1.29.2) (2026-12-07)


### Bug Fixes

* **context-menu:** nest Send to AI under single root item ([#256](https://github.com/Covai-Labs/ace/issues/256)) ([c435822](https://github.com/Covai-Labs/ace/commit/c4358221db0e60edd752f7812a984cffbef550b3))

## [1.29.1](https://github.com/Covai-Labs/ace/compare/v1.29.0...v1.29.1) (2026-12-07)


### Bug Fixes

* **ci:** create OpenForge FRS release directly without non-existent list endpoint ([#247](https://github.com/Covai-Labs/ace/issues/247)) ([870e510](https://github.com/Covai-Labs/ace/commit/870e510fcfbc9623229d1606ce2185a1f304599a))
* **export:** render math spans without bare dollar delimiters ([#249](https://github.com/Covai-Labs/ace/issues/249)) ([#251](https://github.com/Covai-Labs/ace/issues/251)) ([33486ae](https://github.com/Covai-Labs/ace/commit/33486ae91c8c98eaba45c742a92fccd63c60a816))
* **formatters:** avoid parsing currency as inline math ([#249](https://github.com/Covai-Labs/ace/issues/249)) ([#250](https://github.com/Covai-Labs/ace/issues/250)) ([a1437a8](https://github.com/Covai-Labs/ace/commit/a1437a8f9cd43f164758bf8c4090ba614385019d))
* **preview:** render math spans without bare dollar delimiters ([#249](https://github.com/Covai-Labs/ace/issues/249)) ([#252](https://github.com/Covai-Labs/ace/issues/252)) ([335f827](https://github.com/Covai-Labs/ace/commit/335f8270e0afec08551be5507eab1f86b5c04f73))

## [1.29.0](https://github.com/Covai-Labs/ace/compare/v1.28.0...v1.29.0) (2026-12-05)


### Features

* add Export Light Mode option for print-friendly PDF exports ([#238](https://github.com/Covai-Labs/ace/issues/238)) ([b74495e](https://github.com/Covai-Labs/ace/commit/b74495e3acc63c4ca89248892c848769cdd731fc))
* **theme:** separate export theme from UI theme ([#239](https://github.com/Covai-Labs/ace/issues/239)) ([63b5db8](https://github.com/Covai-Labs/ace/commit/63b5db8cd3729fe58a1801f2ed686a7491a6b5b4))


### Bug Fixes

* **chatgpt:** resolve AsyncImage tags via metadata.genui_components ([#241](https://github.com/Covai-Labs/ace/issues/241)) ([257f564](https://github.com/Covai-Labs/ace/commit/257f5643c5a09a6bf30eda573177f0f8d124a99e))
* **ci:** harden OpenForge mirror shell vars, release token, and FRS retry ([#235](https://github.com/Covai-Labs/ace/issues/235)) ([48d36f1](https://github.com/Covai-Labs/ace/commit/48d36f15016422fbd2289d056168b179e86b32c0))
* **html:** prevent premature code block close on &lt;/div&gt; and multi-char fences ([#243](https://github.com/Covai-Labs/ace/issues/243)) ([e3f0c55](https://github.com/Covai-Labs/ace/commit/e3f0c553b3e4adf26c16cb704b7120bee79a7d2f))
* **html:** render ChatGPT DIL/GenUI layouts and inline SVG graphics ([#240](https://github.com/Covai-Labs/ace/issues/240)) ([14f2cd7](https://github.com/Covai-Labs/ace/commit/14f2cd734b3d67bcf153aa305cf3578236537b8a))

## [1.28.0](https://github.com/Covai-Labs/ace/compare/v1.27.1...v1.28.0) (2026-11-28)


### Features

* add includeLink option and update Chrome extension name ([#227](https://github.com/Covai-Labs/ace/issues/227)) ([621a3dc](https://github.com/Covai-Labs/ace/commit/621a3dc08fe15cff78441a6ec8055f66e4c89070))
* **parser:** add Dola (dola.com) parser and transfer target support ([#224](https://github.com/Covai-Labs/ace/issues/224)) ([2fa9930](https://github.com/Covai-Labs/ace/commit/2fa9930d365946eb34cb78c25f4409c28a8776cc))
* **png:** split long PNG exports into crisp parts (ZIP) by default ([#222](https://github.com/Covai-Labs/ace/issues/222)) ([168e466](https://github.com/Covai-Labs/ace/commit/168e466c71703f940c976afada4284b476a49a3c))


### Bug Fixes

* **google-search-ai:** strip highlight boundary labels and unwrap &lt;mark&gt; tags ([#228](https://github.com/Covai-Labs/ace/issues/228)) ([e544f62](https://github.com/Covai-Labs/ace/commit/e544f6286f061e38bd62ec5d9c8024c49f2a8176))

## [1.27.1](https://github.com/Covai-Labs/ace/compare/v1.27.0...v1.27.1) (2026-11-27)


### Bug Fixes

* persist ToC & page break settings and sync Copy Chat export options ([#218](https://github.com/Covai-Labs/ace/issues/218)) ([4682dce](https://github.com/Covai-Labs/ace/commit/4682dcef8896e928f4dabda4a9ff97fc5a15d33a))
* **preview:** render Word (.doc) format in preview iframe ([#221](https://github.com/Covai-Labs/ace/issues/221)) ([1b141f6](https://github.com/Covai-Labs/ace/commit/1b141f6b4dd93dfa1ffeb41aaf6cbeee553caf3a))

## [1.27.0](https://github.com/Covai-Labs/ace/compare/v1.26.2...v1.27.0) (2026-11-26)


### Features

* **ui:** redesign popup with tabs, extraction mode, options popover, and shortcuts ([#212](https://github.com/Covai-Labs/ace/issues/212)) ([2780afa](https://github.com/Covai-Labs/ace/commit/2780afa2298d4f3c1fa13d490b0d4709f829f4ab))
* **ui:** redesign workspace with framed code card, open-webui format, and shortcuts ([#213](https://github.com/Covai-Labs/ace/issues/213)) ([346a6ef](https://github.com/Covai-Labs/ace/commit/346a6ef8a069fd660b4effb028e5b308a899ad66))
* **ui:** unified theme tokens, tooltip/shortcut utilities, and browser commands ([#210](https://github.com/Covai-Labs/ace/issues/210)) ([5d72a1b](https://github.com/Covai-Labs/ace/commit/5d72a1b5bcbdbda0012ea53b274d18a7a129e266))


### Bug Fixes

* **ci:** use local workspace decant-core in release builds ([#217](https://github.com/Covai-Labs/ace/issues/217)) ([358def3](https://github.com/Covai-Labs/ace/commit/358def34751a0508e0bb26ec8903fb956603a993))
* **ui:** declutter popup with inline options accordion, larger size, and icon/dot fixes ([#214](https://github.com/Covai-Labs/ace/issues/214)) ([6f301c9](https://github.com/Covai-Labs/ace/commit/6f301c9e8c477e03699db5669ffafe9b86a3f488))
* **ui:** options theme tokens & compact single-row workspace redesign ([#215](https://github.com/Covai-Labs/ace/issues/215)) ([9da4ca2](https://github.com/Covai-Labs/ace/commit/9da4ca282d5bb94acfdbedc29a789f725cb3e060))

## [1.26.2](https://github.com/Covai-Labs/ace/compare/v1.26.1...v1.26.2) (2026-11-26)


### Bug Fixes

* **perplexity:** paginate thread API, extract Sources links, and clean DOM timestamps ([#209](https://github.com/Covai-Labs/ace/issues/209)) ([9f11245](https://github.com/Covai-Labs/ace/commit/9f1124571db9096e1b4ecb0f7c4c8f3cd03ebe4e))
* preferences .doc option, Search AI entity links, and AI Studio virtualized turns ([#207](https://github.com/Covai-Labs/ace/issues/207)) ([74032cc](https://github.com/Covai-Labs/ace/commit/74032cc5165122b7cb563f10e9319f001adf8631))
* **qwen:** add API-first extraction and multi-block DOM fallback ([#208](https://github.com/Covai-Labs/ace/issues/208)) ([4264bd6](https://github.com/Covai-Labs/ace/commit/4264bd66b9ddfe47a5417f36a84e48ff2066b4c6))

## [1.26.1](https://github.com/Covai-Labs/ace/compare/v1.26.0...v1.26.1) (2026-11-25)


### Bug Fixes

* **transfer:** percent-encode spaces as %20 in PKM app URIs ([#203](https://github.com/Covai-Labs/ace/issues/203)) ([84d1ca3](https://github.com/Covai-Labs/ace/commit/84d1ca3cb68a39ba210dc397c7e34c891890f541))

## [1.26.0](https://github.com/Covai-Labs/ace/compare/v1.25.1...v1.26.0) (2026-11-20)


### Features

* **export:** add Open-WebUI JSON export format ([#200](https://github.com/Covai-Labs/ace/issues/200)) ([594166d](https://github.com/Covai-Labs/ace/commit/594166db474476593f73ff6c4a8114903ca5ed6e))


### Bug Fixes

* **claude:** support incognito and modern assistant DOM selectors ([#199](https://github.com/Covai-Labs/ace/issues/199)) ([f8cecad](https://github.com/Covai-Labs/ace/commit/f8cecada6da612a851ab0f660c26eeea258aedf1))
* **decant:** synchronize standalone lockfile, format core files, and fix sync release convention ([#186](https://github.com/Covai-Labs/ace/issues/186)) ([45107f4](https://github.com/Covai-Labs/ace/commit/45107f43e319d6777124f014a4e121f390b34c6c))
* **export:** resolve PDF negative padding alignment and support full-bleed theme background ([#198](https://github.com/Covai-Labs/ace/issues/198)) ([781ef4f](https://github.com/Covai-Labs/ace/commit/781ef4fedd1bbb326abfe62b442bfceaf93f04fe))
* **legal:** split FOSS linking exception from LICENSE for SPDX detection ([#188](https://github.com/Covai-Labs/ace/issues/188)) ([3a17981](https://github.com/Covai-Labs/ace/commit/3a1798123be5088ad12f8c5d4246d7e30042ae3e))

## [1.25.1](https://github.com/Covai-Labs/ace/compare/v1.25.0...v1.25.1) (2026-11-10)


### Bug Fixes

* **quality:** address Sonar security, unhandled promises, and a11y label issues ([#180](https://github.com/Covai-Labs/ace/issues/180)) ([39e8844](https://github.com/Covai-Labs/ace/commit/39e8844d03d5c590ac95df5416cdbeac23ff59f2))

## [1.25.0](https://github.com/Covai-Labs/ace/compare/v1.24.0...v1.25.0) (2026-11-06)


### Features

* **article:** add web article extraction engine selection and modernize popup banner ([#174](https://github.com/Covai-Labs/ace/issues/174)) ([39124da](https://github.com/Covai-Labs/ace/commit/39124da6b799a05938f60ee045c383336e25d956))


### Bug Fixes

* **ci:** prevent shell injection from commit author metadata in sync-decant workflow ([#161](https://github.com/Covai-Labs/ace/issues/161)) ([5a2a653](https://github.com/Covai-Labs/ace/commit/5a2a653f271c1d2a7216b6e77c4bda12ca8f595a))
* **decant-core:** harden parsers and utilities against ReDoS and nested complexity ([#165](https://github.com/Covai-Labs/ace/issues/165)) ([a477349](https://github.com/Covai-Labs/ace/commit/a4773497e8e578adc8f86d86f2ead28c2860aa55))
* **duck-ai:** register DuckAIParser in content scripts and manifest ([#170](https://github.com/Covai-Labs/ace/issues/170)) ([#171](https://github.com/Covai-Labs/ace/issues/171)) ([ff3d343](https://github.com/Covai-Labs/ace/commit/ff3d343d6933127327b74ba9cdd513f3e511412c))
* **formatters:** harden markdown regexes and tag stripping against ReDoS ([#166](https://github.com/Covai-Labs/ace/issues/166)) ([d7e2e05](https://github.com/Covai-Labs/ace/commit/d7e2e05d4bec2520ed296e0e75ba4ee170b7b5a1))
* **security:** resolve image formatter XSS and test server path traversal ([#164](https://github.com/Covai-Labs/ace/issues/164)) ([1c44758](https://github.com/Covai-Labs/ace/commit/1c4475849c641252d81f0b4842eb3391081e8772))
* **security:** resolve SARIF security vulnerabilities and privacy leaks ([#163](https://github.com/Covai-Labs/ace/issues/163)) ([37ca9ab](https://github.com/Covai-Labs/ace/commit/37ca9ab2b9b2249d7e98775f41e476f618eaf720))

## [1.24.0](https://github.com/Covai-Labs/ace/compare/v1.23.1...v1.24.0) (2026-10-26)


### Features

* **permissions:** migrate downloads and clipboardWrite to optional permissions ([#159](https://github.com/Covai-Labs/ace/issues/159)) ([94e53d6](https://github.com/Covai-Labs/ace/commit/94e53d653fa426139f228fe777b56f538f9863e8))

## [1.23.1](https://github.com/Covai-Labs/ace/compare/v1.23.0...v1.23.1) (2026-10-24)


### Bug Fixes

* **chatgpt,downloads:** fix ChatGPT preview on Firefox and defer blob URL revocation ([#153](https://github.com/Covai-Labs/ace/issues/153)) ([#154](https://github.com/Covai-Labs/ace/issues/154)) ([7d979d5](https://github.com/Covai-Labs/ace/commit/7d979d5dd182accba1cbeeb35e081d79098f550e))
* **ci:** resolve SonarCloud source-test path overlap and add CodeQL workflow_dispatch ([#147](https://github.com/Covai-Labs/ace/issues/147)) ([11996e5](https://github.com/Covai-Labs/ace/commit/11996e55c3fc90090f119f450ae461806ab5a410))
* **google-search-ai:** preserve citation chips, RHS sources, and align multi-turn queries ([#109](https://github.com/Covai-Labs/ace/issues/109)) ([#156](https://github.com/Covai-Labs/ace/issues/156)) ([b8c3ecd](https://github.com/Covai-Labs/ace/commit/b8c3ecd31ea7289bcdca9707fda1ee1b78a653eb))

## [1.23.0](https://github.com/Covai-Labs/ace/compare/v1.22.0...v1.23.0) (2026-10-20)


### Features

* add multi-tab batch chat export and LLM synthesis ([#144](https://github.com/Covai-Labs/ace/issues/144)) ([d71a8b1](https://github.com/Covai-Labs/ace/commit/d71a8b10338f9af31eb234a458eef8a56d8fea7e))


### Bug Fixes

* **batch:** add downloads permission, update synthesis prompt, and position batch at top of popup ([#146](https://github.com/Covai-Labs/ace/issues/146)) ([031aba1](https://github.com/Covai-Labs/ace/commit/031aba1a3e98d0cb331d7fc74921ec137fee8ff1))
* **decant:** restore standard prettier formatting and config for decant-core ([f5664de](https://github.com/Covai-Labs/ace/commit/f5664deba4cd436a559a0406c1bc074a9f3d180c))
* **decant:** sync package-lock with standalone dependencies ([3294267](https://github.com/Covai-Labs/ace/commit/32942679cd01c40e25cac2076e9147b49ca3b361))
* **decant:** update decant-core README note and isolate format check ([b85fcc4](https://github.com/Covai-Labs/ace/commit/b85fcc4e457dcd9c0d35802d1ab4e43c6ce11d2e))
* **gemini:** preserve linked text and images in html and pdf exports ([#110](https://github.com/Covai-Labs/ace/issues/110)) ([#140](https://github.com/Covai-Labs/ace/issues/140)) ([e47b37d](https://github.com/Covai-Labs/ace/commit/e47b37d99ea3a01d5b5c33f0bd412ccc6afa4bfb))
* **security:** update scanner exclusions, sanitize test fixture, and add secret prevention test ([#141](https://github.com/Covai-Labs/ace/issues/141)) ([ded1a50](https://github.com/Covai-Labs/ace/commit/ded1a50cee765594bfc3ffa4d87a2991ea707fc2))

## [1.22.0](https://github.com/Covai-Labs/ace/compare/v1.21.0...v1.22.0) (2026-10-14)


### Features

* **ci:** migrate to release-please automation and extension packaging ([#115](https://github.com/Covai-Labs/ace/issues/115)) ([423f338](https://github.com/Covai-Labs/ace/commit/423f3383f4038ab2c9d06844bc90c06c75c5fcdb))
* option to leave attached files out of exports ([#100](https://github.com/Covai-Labs/ace/issues/100)) ([#119](https://github.com/Covai-Labs/ace/issues/119)) ([4952b03](https://github.com/Covai-Labs/ace/commit/4952b03d2dde10ee26af6d4a5261eea89a100d18))
* reflect user default export format in context menu ([#111](https://github.com/Covai-Labs/ace/issues/111)) ([#125](https://github.com/Covai-Labs/ace/issues/125)) ([e9f2677](https://github.com/Covai-Labs/ace/commit/e9f26772d6ea8657b01a1b4eb0ee6b5ef9c1aac3))
* **web:** add featured-on page with Launchpadly backlink ([df59986](https://github.com/Covai-Labs/ace/commit/df5998695dcc812c2296122b830d9255e26a3021))
* **web:** add PeerPush backlink to featured-on page ([1b507bd](https://github.com/Covai-Labs/ace/commit/1b507bdf90343fe23201a263c87cf8aa7c600390))


### Bug Fixes

* **chatgpt:** support export in logged-out / anonymous session ([#96](https://github.com/Covai-Labs/ace/issues/96)) ([#127](https://github.com/Covai-Labs/ace/issues/127)) ([3b8a70a](https://github.com/Covai-Labs/ace/commit/3b8a70a67b66d21331e21f6040053cd34aa77500))
* **html:** keep underscores inside words out of emphasis ([#120](https://github.com/Covai-Labs/ace/issues/120)) ([ea9877b](https://github.com/Covai-Labs/ace/commit/ea9877bff9ea007648f2ecbf3333187ae4e14435))
* inline conversation images and improve formatting in Word (.doc) exports ([#113](https://github.com/Covai-Labs/ace/issues/113)) ([#126](https://github.com/Covai-Labs/ace/issues/126)) ([1758470](https://github.com/Covai-Labs/ace/commit/1758470b1c2084f83c55a42231c6337e169d062d))
* update installation instructions for AI Chat Exporter to clarify Edge compatibility ([7111410](https://github.com/Covai-Labs/ace/commit/7111410b155398e905bb2afac62b1c77290bc438))
