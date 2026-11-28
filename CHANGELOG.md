# Changelog

## 0.2.0
Power framework and a first batch of hunter powers from the core rules.

- Roll dialog: powers add automatic bonus dice and offer options to tick before rolling ("sacrifice 1 Coup before
  the attack"); the cost is paid when the roll is made.
- Esprit powers: esprit stars count as successes where the power says so, "5 or more successes" extras are applied.
- Reactions: buttons on the result card for the hunter who was hit (Göttliche Intervention, Schmerzen ignorieren, …).
- Start-of-fight, round-start and Ini 0 powers (buffer LP, Blessings, Panzermeister, Glorreicher Sieg, …).
- About 50 powers and upgrade effects are wired up; see `scripts/powers/core.mjs`.
- `api.once`, `api.gainResource`, `api.hasPower` for scripts.

## 0.1.1
After the first live test (system 3.0.6, Foundry 14, GM and player seat).

- Comparative powers with several effects ("1 Malusstufe + 1 Lähmungsstufe pro Differenzerfolg") apply all of them.
- Riders and powers that name two conditions are split correctly.
- Hex growth "for every hunter with …" counts those hunters; other conditional Hex growth is shown to the GM as a reminder instead of being applied.
- Result cards only mention a condition when the optional condition rule is switched on.
- English display: window titles such as "Rolle: Alchemist", the roll button, focus and attribute labels in dialogs.

## 0.1.0
First version. Written against system 3.0.3 on Foundry 14 and checked with unit tests for the rules and the
notation parser; not yet played in a live world.

- Attacks: targets, dodge and parry reactions, armour, buffer LP, pain and mind damage, undo.
- Riders: persistent influences, resource theft, blood healing, arcane surge, armour piercing, AP 0 advantage,
  Hex charge, mob support, exploit weakness, additional damage dice.
- Comparative powers ("12 gegen Geistesstärke, …") with a roll request for the targets.
- NPC notation parser for attacks, powers and traits in the notes of compendium enemies.
- Ini 0: persistent damage, enemy reductions, Hex growth, regeneration, reduction-roll buttons for hunters.
- Scripted powers: code registry and a GM script editor.
- English display layer for the interface and the names of core content.
