# M1 findings (Fireplace setup)

Status: card pool loads (387 cards) and a random full game runs headlessly.

1. **`pip install git+...fireplace` is not enough.** `fireplace/cards/CardDefs.xml`
   is a Git LFS pointer and LFS objects are not served anonymously here. The fork
   must carry a real `CardDefs.xml`, or the server must generate one at setup.
   Current approach: take `CardDefs.xml` from a pinned `hearthstone-data` wheel
   (build 36393.1 used in testing) and drop it into the fork checkout.
   `CardDefs.xml` is Blizzard card text data: keep it out of any public repo.
2. **Python 3.13 needs `setuptools<81`** (`pkg_resources` import in
   `fireplace/__init__.py`); otherwise it ran unpatched. Replace the import in the fork.
3. **`CardSet.CORE` is the modern Core set.** Basic = `CardSet.BASIC` (142 cards),
   Classic = `CardSet.EXPERT1` (245). `card_pool.POOL_SETS` uses those.
4. **`hearthstone-data` starts at build 23321**, so 2014-era stats cannot come from it.
   The M10 override table stays the plan. Leeroy Jenkins is 5 mana in all data seen.
5. Fork checkout used for testing lives outside the repo at `/home/user/fireplace-fork`
   (editable install). It is not yet a GitHub fork.

Next: M2 (observer + executor); first confirm `action_start`/`action_end` in `fireplace/game.py`.
