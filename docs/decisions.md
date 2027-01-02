# Decisions

One entry for each choice that later work depends on: what, why, and what would change our mind. Newest first. An entry is replaced by a newer one, never rewritten.

## Proposed, to confirm by Flo — Screens are written in React

New screens are written in React, and an old one moves when it needs real work. There is no rewrite of everything at once. React draws the screen from the data and escapes text by itself, which replaces 224 places that write HTML by hand and eight copies of the escape function. Claude knows it well, while the patterns of this code must be learned again in each session.

It is not for speed: the page is already usable about 90 ms after it is opened (empty database, a recent Mac). A trial page, built with Vite and served by the Python server, respected the security rules of Culture Corn and showed a dangerous title as plain text. React adds about 200 KB, read from the same computer.

What would change our mind: Culture Corn, the first screen, ends with more code, more browser tests or slower changes than before.

## Proposed, to confirm by Flo — New page code is TypeScript, built with Vite

Plain JavaScript lets through the mistakes an AI makes most. Six were planted in this code: the present lint caught one, TypeScript files at least five. The whole page is checked in under a second, against minutes for the browser tests. Vite builds the page into plain files, in well under a second for the trial; it does not check types, so the compiler runs beside it.

The cost: today Vi Studio starts with Python alone. With a build, Node is needed on the computer that builds.

## 2027-01-02 — The backend stays in Python

Vite does not replace it: Vite makes the files of the page, and Python serves them, holds the data and the keys, and talks to the models. The backend answers quickly, its 833 tests take under a minute, and the slow part of an answer is the model. Writing it again in TypeScript would share types with the page, but would put the vault, the database and 15,000 lines at risk for that. Examples of answers checked on both sides give most of the same protection. Its weakness is structure and missing types, which stage 5 repairs.
