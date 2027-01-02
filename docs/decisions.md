# Decisions

One entry for each choice that later work depends on: what, why, and what would change our mind. Newest first. An entry is replaced by a newer one, never rewritten.

## 2027-01-02 — A page that already works is not rewritten in a framework

The app is usable about 90 ms after it is opened and changes page in 11 to 33 ms (empty database, a recent Mac). A rewrite would risk features for no speed. Look at this again at the end of stage 4 of the roadmap, for one screen, if the code that draws it is still where most bugs come from.

## 2027-01-02 — The backend stays in Python

It answers quickly, its 833 tests take under a minute, and the slow part of an answer is the model. Its weakness is structure and missing types, which stage 5 repairs.

## Proposed, to confirm by Flo — New page code is TypeScript, built with esbuild

Plain JavaScript lets through the mistakes an AI makes most. Six were planted in this code: the present lint caught one, TypeScript files at least five. The whole page is checked in under a second, against minutes for the browser tests. esbuild builds a file in milliseconds, and Node runs the `.ts` files of the unit tests as they are. The cost is two development tools and a build step before the server starts.
