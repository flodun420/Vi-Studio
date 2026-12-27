# Step 3: Game Master

**Model: Opus.** Read `00-overview.md` first. Never quote a hidden story element from `backend/dossiers/`.

**Files:**
- Create: `backend/gm_intent.py`, `tests/test_gm_intent.py`, `tests-frontend/gm-checks.spec.js`
- Modify: `backend/gm_checks.py`, `backend/gm_time.py`, `backend/gm_scene.py`, `AGENTS.md`
- Test: `tests/test_gm_period.py`, `tests/test_gm_live.py`, `tests/test_gm152.py` (page and Python give the same rolls). No browser test covers `Roll d20` today

**Interfaces produced**, in `backend/gm_intent.py`:
- `wanted(action) -> str`: the action, through `plain()`, without the parts the player refuses. Empty when all of it is refused.
- `refuses(action) -> bool`: some part is refused.

### Task 1: the bonus shown is the bonus rolled

- [ ] **Failing tests**: with 2 in the attribute, `prepare_check` with `action: True` gives a modifier of 4 for `fortitude`, `save_reflex` and `will`; die 8 against 12 succeeds; a counterattack stays at 3; an ordinary skill does not change. The parity test compares the page and Python on direct actions too. In the browser, `I dodge.` shows `+4` and the journal records `+4`.
- [ ] A save adds `2 + attribute`, as in the standard branch, by one shared function. Commit `Roll the save bonus the player sees`.

### Task 2: what the player refuses

The rule of `wanted`: cut the action into parts at `. ; ,`, at `but`, `mais`, `then`, `puis`, `alors`, and at `and` or `et` followed by a subject (`i`, `we`, `je`, `j'`, `nous`, `on`). Drop a part that holds `ne` or `n'` with `pas`, `plus` or `jamais`; `do not`, `don't`, `won't`, `will not`, `never`, `not going to`; `refuse`, `decline`, `reject`, `rejette` (accents are gone after `plain()`); `hold my fire`, `retiens mon tir`; `non merci`, `no thanks`; `pas question`, `hors de question`, `no way`. `sans <verb>` and `without <verb>ing` drop those words only. `ne … que` and `can't wait to` are not refusals.

- [ ] **Failing tests** in `test_gm_intent.py`, with `''` for a full refusal:

| Action | What stays contains | Does not contain |
|---|---|---|
| `Je ne pars pas pour Coruscant.` | `''` | |
| `I refuse to fly to Coruscant.` | `''` | |
| `Je refuse de rester, je pars pour Coruscant` | `pars pour coruscant` | `rester` |
| `Je ne reste pas ici et je pars pour Coruscant` | `pars pour coruscant` | `reste` |
| `I don't sleep, I search the room` | `search the room` | `sleep` |
| `Je pars sans attendre pour Coruscant` | `pars`, `coruscant` | `attendre` |
| `Je ne pars que pour Coruscant` | `pars`, `coruscant` | |
| `I can't wait to fly to Coruscant` | `fly to coruscant` | |

- [ ] Implement, pass, commit `Read what the player refuses`.

### Task 3: time and trips

- [ ] **Failing tests** in `test_gm_period.py`, from Taris, minutes from `elapsed`:

| Action | Destination | Minutes |
|---|---|---|
| `Je pars pour Coruscant` | Coruscant | 600 |
| `Je voyage de Taris à Coruscant`, `I travel from Taris to Coruscant` | Coruscant | 600 |
| `Je quitte Taris pour Coruscant` | Coruscant | 600 |
| `I leave Taris and fly to Coruscant` | Coruscant | 600 |
| `Je retourne au temple de Dantooine` | Dantooine | 120 |
| `Je pars de Taris`, `I fly away from Taris` | none | 1 |
| the three refused trips of the audit, `I never return to Coruscant`, `I don't want to go to Coruscant` | none | 1 |
| `Je ne dors pas`, `I don't sleep`, `I do not wait two hours`, `Je n'attends pas jusqu'au matin` | none | 1 |
| `J'attends deux heures` | none | 120 |
| `Je suis prêt`, `Je suis assis`, `Je suis blessé`, `Je suis un pilote`, `Je suis le capitaine` | none | 1 |
| `Je suis le garde à distance`, `Je le suis discrètement`, `Je suis ses traces` | none | 15 |

- [ ] A whole turn from Taris to Coruscant with the arrival confirmed by the scene costs 600 minutes in all, not 645. A refused trip leaves world, clock and events as a plain sentence does.
- [ ] `destination`, `waits` and `elapsed` read `wanted(action)`. Among the worlds named after the verb, the one introduced by `à`, `vers`, `pour`, `jusqu'à`, `to`, `for` or `towards` wins; a world right after the verb and `de`, `from` or `away from` is where one leaves. `suis` means to follow only after `le`, `la`, `les` as an object, or with a clue (`à distance`, `de loin`, `discrètement`, `jusqu'`, `trace`, `piste`).
- [ ] Commit `Keep the player where they chose to stay`.

### Task 4: the narrator respects a refusal

`gm_scene.review` rejects a scene once and asks for another; a second conflict is an error for the player. So a wrong rejection costs as much as a missed one.

- [ ] **Failing tests** in `test_gm_live.py`. Rejected: `Je décline la proposition.` with `Tu acceptes le marché.`; `Je refuse.` with `Tu signes le contrat.` and `Vous signez le contrat.`; `Non merci.` with `Tu paies le marchand.`; `I decline.` with `You sign the contract.` and `You shake on it.`; `Je refuse de tirer.` with `Tu tires.`; `Je ne tire pas.` with `Vous tirez.`; `I hold my fire.` with `You open fire.`
- [ ] **Kept** (Review Focus 5): `Je refuse.` with `Si tu acceptes, il te paiera.`, `Il attend que tu signes.` and `Le marchand accepte ton refus.`; `Je refuse de tirer.` with `Le garde tire. Tu recules.`, `Tu ne tires pas.` and `Tu tires une chaise vers toi.`; `Je tire sur le garde` with `Tu tires.`; `Je ne tire pas.` with `Tu donnes un coup d'épaule dans la porte.`; `Je refuse de payer, je tire` with `Tu tires.`
- [ ] Use `refuses` and `wanted`. A verb counts only when its subject is the player and its clause is a statement: not after `si`, `if`, `que`, `whether`, `unless`, `before`, `avant`, not negated, not inside quotes.
- [ ] Every narration already written in the Game Master tests is still kept: run them all.
- [ ] Commit `Hold the narrator to the player's refusal`.
- [ ] Add `gm_intent.py` to `AGENTS.md`. End of step: rule 8 of the overview.

**Done when:** on port 8778, with a local model, five turns that include a refused trip, a real trip and a dodge behave as above. If no model is available there, say that it was not tried live.
