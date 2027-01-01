# 1.0.2 Release:
## Update Notes:
- You can mark an effect as hidden in the CatKit.
- New settings remove hidden activities and effects from sheets, for players or for GMs.
- Granted By in the CatKit takes a comma separated list and accepts monsters, such as `npc:wolf`.
- A weapon can use a feature's automation if that automation's Granted By names where the weapon came from.
- When several automations match an item, CAT picks the one for its monster first, then the one for what granted it.
- The troubleshooter warns you when a source has several automations for the same items.
- Click a UUID in the troubleshooter's Logs tab to open its document.
## Bug Fixes:
- Monsters in compendiums and monsters with class levels match their own automations.
- Compendiums added as an automation source use their items' monster identifiers, aliases and feature types.
- CAT still finds an item without an identifier while an effect renames it.
- CatKit windows no longer change size on the first click.
- Mass apply no longer skips items with several sources when a scene has unlinked tokens of the same actor.
- Saving an actor's CatKit no longer makes the resistances and immunities from its active effects permanent.
- Updating an automation keeps a spell's chosen ability and free castings.
- Features and prompts can spend Pact Magic and temporary spell slots.
- Features that aren't linked to a class use the automation of a class the actor has.
- The scaling slider shows the right costs, and features that spend Hit Dice roll them.
- Auras and automations keep working when the primary Gamemaster leaves.
- Pushes and pulls stop at walls and the edge of the map.
- An Antimagic Field opens magical walls and areas.
- Attacks stopped by a region show as a miss.
- Reactions to another user's attack run their automations.
- Players without the Use File Browser permission can summon creatures with a random token image.
- The troubleshooter finds more MidiQOL settings that break automations.
## API Update Notes:
- `documentUtils.getEffectData` takes an options object. It can find an effect by `identifier` or build one from scratch.
- `documentUtils.getEffectByIdentifier` can skip hidden effects with `excludeHidden`.
- `sourceType` on registered automations takes a string or a list, with monsters as `npc:` keys.
- New `itemUtils.getAutomationCriteria` and `itemUtils.getSourceTypes`.
- Deprecated until 1.1.0: `getBaseEffectData`, `getEffectData(document, id, options)`, `getMatchFeatType`, `getMonsterIdentifier` and `createItemEffect`.
- `aimCrosshair`, `aimDestination`, `displaceToken` and `teleportToken` can measure their range from another token's space with `rangeToken`.
- New `regionUtils.getStandingPath`, `getUncutShapes` and `getUncutBounds` for walls and regions an Antimagic Field opened, and `splitSegments` and `getRingPush` for paths.
- New `workflowUtils.setAttackRoll` replaces an attack roll and updates its critical hit or fumble.
- New `effectUtils.isFromItem`.

# 1.0.1 Release:
## Update Notes:
- Aura triggers can fire once per combat for each creature, and roll for every source of the aura, not only the nearest.
- CatKit shows or hides dependent generic options as soon as the option they depend on changes.
- The settings window only adds a credits section to modules whose authors set a Ko-fi or Patreon link for CAT.
- Identifier lookups and consumption targets also find items under an automation alias, such as Ki for Monk's Focus.
## Bug Fixes:
- Items with a default identifier, such as `new-spell`, never match an automation. Automations with such an identifier log an error and are not registered.
- An activity with a low save DC no longer skips its own macros when it also has an actor-wide one.
- Scaled optional damage bonuses no longer lose their ability modifier.
- Mass apply no longer skips a spell cast from an item when its source differs from the one the item now links to.
- Effects that end when another creature attacks also end once their source is gone.
- No more libWrapper conflict warning with DDB Importer over consumption targets.
## API Update Notes:
- New `activityUtils.getAvailableResource` and `actorUtils.getAvailableSpellSlots` return how much of a resource an actor has left.
- New `activityUtils.getConsumedIdentifiers` returns the identifiers of the items an activity consumes uses from.
- New `activityUtils.getDefaultConsumption` returns the resources an activity spends by default.
- New `activityUtils.getScalingOptions` and `activityUtils.getMaxScaling` return the scaling an actor can pay for, and `activityUtils.getScaledFormula` the damage or healing formula at a scaling step.
- New `dialogUtils.selectScaling` prompts for an activity's scaling, showing each choice's cost and dice, with a checkbox per cost.
- New `tokenUtils.getWeaponAttacksInReach` returns the attack activities of a token's equipped weapons that reach a target.
- New `workflowUtils.isOpportunityAttack` checks whether a workflow is an opportunity attack.
- New `withFormulaScaling` on roll and damage bonuses scales a custom formula. These bonuses also spend the scaling picked on their slider, and pay their costs even with no activity set to roll.
- `tokenUtils.findNearby` can include tokens hidden by the GM.
- `dialogUtils.selectDamageType` can offer to keep the current damage type.
- A macro can set the `summon.claimed` workflow property to stop the summon generic from creating its creatures.

# 1.0.0 Release:
## Update Notes:
- Monster feature automations now match a monster's natural weapon with the same identifier, or any weapon when the automation is for that monster. Applying the automation turns the weapon into a monster feature.
- A use is canceled and refunded when its automations remove every target as invalid, unless the activity has an area.
- The troubleshooter export is always in English.
- A cast activity that sets its spell's target to self casts the spell on the caster, whatever is targeted.
## Bug Fixes:
- Manual roll prompts left blank now show Dice So Nice dice. Values typed into the prompt still follow its manual roll setting.
- Pushes and pulls on square grids move the full distance. A Large creature pushed off-center no longer stops a square short.
- A canceled use of a concentration spell no longer leaves its concentration behind.
- A spell cast through a cast activity is automated on its first cast.
- A grapple no longer drops when the grappler drags its target.
## API Update Notes:
- New `tokenUtils.getChargeMovementId` checks for a straight-line charge toward a target, counting each movement once.
- New `actorUtils.isWithinSize` checks that an actor is no larger than a size.
- New `effectUtils.isFromActor` checks whether an actor applied an effect.
- New `allowNoTargets` workflow property lets a use go on after the targeting pass removes every target.
- New `workflowUtils.retarget` drops a target and offers the user another enemy in range.
- New `levelChanged` item pass runs after a class item's level changes.
- `compendiumUtils.getFilteredActors` takes `identifiers` and `rules` options. Setting `rules` also searches that ruleset's SRD.

# 0.1.14 Release:
## Update Notes:
- New Allow Automated Animations Sounds setting in Animations, shown while CAT Animations is set to On & Override. The Automated Animations sound still plays on items a CAT animation overrides.
- New Heroic Inspiration Rerolls setting in Mechanics. A character with Heroic Inspiration is asked to spend it to reroll a die after an attack, damage roll, saving throw or check.
- New Legendary Actions Prompt setting in Mechanics. Before a turn ends, the Gamemaster is asked whether each other creature with legendary actions left takes one.
- Medkit effect conditions are saved as statuses. Re-pick conditions on effects made in earlier versions.
- Automations limited to a granting species or class now match items whose source carries a D&D Beyond Importer book suffix, and win over an unrestricted automation with the same identifier.
- New "Hit points above 0" effect special duration.
- New Exclude Creature Types option on the `aura` generic.
- New generic macro: `summonEquipmentBag`, set on a container. A summon spawns carrying the bag's contents, and they return to the bag when it is dismissed or replaced.
  - Items in the bag have Equip and Attune toggles in their context menu, which set their state on the summon.
  - When a summon is dismissed, its owner is asked whether to take any loot it picked up. The loot goes into the bag.
## Bug Fixes:
- Dice added partway through a roll, such as `(1 + 1)d6`, no longer prompt on digital rolls, and otherwise prompt whoever fulfills manual rolls.
- Summon placement measures range from the summoner's nearest space and snaps to the summon's size. Large summoners can place a Medium summon right next to them.
- Items without a stored identifier match automations by their name again, instead of all showing as outdated and updating into the same automation.
- Class and species features no longer match monster feature automations with the same identifier.
- With CAT Animations set to On & Override, Automated Animations active effect animations no longer play on effects from items a CAT animation overrides.
- Updating a feature that casts a spell removes the cached spell left over from its old activity. Those leftovers no longer stay outdated after reporting a successful update.
## API Update Notes:
- `flags.cat.ignoreSpecialDuration` on an item lists effect identifiers whose CAT special durations it does not trigger.
- Movement macros receive the move's `waypoints`.
- `flags.cat.moveThroughCreatures` lets an actor move through and stop in hostile creatures' spaces.
- New `workflowUtils.dropToZero` drops tokens to 0 hit points.

# 0.1.13 Release:
## Update Notes:
- Improved logging for automation failures.
- The troubleshooter checks that midi-qol warns or blocks when an Incapacitated actor acts.
- An effect with `flags.cat.follow.mode` set to `ride` makes its owner's token ride on the leader.
- New Check for Updates setting. Once a day, the GM gets a chat card with release notes when CAT or a module built on it has a new release. The troubleshooter lists available updates.
- New Outdated Automations Card setting. When the world loads, the GM gets a chat card counting outdated automations, with a Mass Apply button.
- The troubleshooter flags enabled compendium settings whose compendium no longer exists.
- The settings window and welcome cards list each CAT module's authors, with their Ko-fi and Patreon links.
- New Summons settings: Update Companion Initiative and Group Summons With Owner.
- New Disable Blinded and Invisible Visuals interface setting.
- New Devil's Sight Sense setting in Mechanics.
## Bug Fixes:
- Moving a group actor's token no longer throws an error.
- Summon name and image overrides apply again.
- Fixed Mass Apply errors on cached spells and unloaded encounter or vehicle members.
- The Optional Bonus dialog only offers scaling when the activity can scale, so cantrips and activities without scaling no longer show it.
- Rolls during a midi-qol workflow no longer log midi-qol's `Workflow.getWorkflow` deprecation warning.
- Only the GM sees the quick outcome buttons on manual roll prompts.
- Optional save, check and skill bonuses are offered again when a player's own client makes the roll.
## API Update Notes:
- Modules can set `flags.cat.kofi` and `flags.cat.patreon` on their manifest authors to show support links.
- New `tokenUtils.moveToken` moves a token along waypoints, asking a GM when the user lacks permission.

# 0.1.12 Release:
## Update Notes:
- **BREAKING**: registered advancement scales now require `itemKey`, a replacement for `classIdentifier`. This expands support for scales to backgrounds, feats, and races.
- New `animationUtils.pickFile` returns the first Sequencer database path that exists.
- New `animationUtils.resolveFile` resolves Sequencer database paths.
- New `tokenCreated` and `tokenDeleted` movement passes.
- New `tokenUtils.getLinearDistanceMoved` returns how far a token moved in a straight line at the end of its movement. Its `toward` option only counts a line that points toward a given token.
- New Drag Grappled Creatures setting in Mechanics, and a matching toggle on each grapple's CatKit.
- Animations can register `manual` roles. The Medkit's Manual toggle then shows one file field per role.
- Summon token images accept Sequencer database paths, comma-separated to fall back.
- The summon picker goes to the item's owner unless Owner Picks is turned off.
- `tokenUtils.grapple` accepts `escapeDisadvantage`, giving the target disadvantage on checks to escape that grapple.
- Grappled creatures are dragged behind their grappler along its path, stopped by walls. Dragging costs 1 extra foot per foot unless the creature is two or more sizes smaller (or Tiny under the 2024 rules).
- A grapple ends when the grappler or target moves out of reach.
- An effect with `flags.cat.follow.leader` set to a token uuid makes its owner's token move along with that token.
- Antimagic Field: magical activities, bonuses and teleports skip creatures inside the field, magic weapons and ammunition lose their bonus against them, and magical walls, lights and darkness are suppressed where the field covers them.
- A damage bonus whose `onUse` returns `false` is dropped from the roll.
- Effects removed by a CAT special duration are deleted with `expiry-reason` set to `cat:specialDuration`.
## Bug Fixes:
- Optional bonuses with no formula, such as the Arcane Jolt heal rider, no longer error when taken.
- Summon placement works for creatures with wildcard token images.
- Synthetic and fast activity rolls no longer force the attack roll dialog closed. The attack still rolls automatically and its dialog follows the user's fast-forward setting.
- Gambit's Premades Counterspell no longer triggers on a spell's hidden follow-up activities that spend no slot.
- Spell bonuses count Pact Magic slots and start at the lowest level with a slot left.
- Grappling a creature the grappler already holds no longer adds a second grapple.
# 0.1.11 Release:
## Update Notes:
- New DDB Importer Integration setting. CAT mass applies automations to DDBI character imports and munches.
- New Who Answers Dialogs setting routes player dialogs to the Player, the Gamemaster or Both.
- New Dialog Position client setting picks one of nine screen positions.
- New NPC Chat Cards Follow Disposition setting, on by default. Automation chat cards from hostile or secret NPCs post to the Gamemaster only.
- New Inspect Data Issues option in the actor and scene CatKits finds and re-applies automated items that no longer match their automation.
- New Disable Auras option in the scene CatKit.
- Mass apply takes defaults instead of prompting.
- Mass apply writes each actor's items in one update.
- Settings export and import cover every module that depends on CAT.
- Features on an NPC with a class item match class feature automations.
- `workflowUtils.completeActivityUse` and `completeItemUse` roll damage by default.
- New `automationUtils.remoteMacro` runs a registered remote macro on another client. The macro gets an abort signal that closes its dialogs when the call times out.
- `activityUtils.getRange` measures through midi-qol, so range bonuses apply.
- New `document` configuration type and `dialogUtils.abilityDialog`.
- The CatKit generic feature picker groups generics by category. Search matches a generic's display name, identifier or category.
- New effect special durations: Missed by effect source, and Missed Attack (any, or `missedAttack:mwak`, `rwak`, `msak`, `rsak`).
- New Quick Conditions: Attack Roll Mode and Target Has Effect.
- New spell school resistance and vulnerability, such as `flags.cat.SR.evo`, in DAE and the actor CatKit.
- New `flags.cat.grappleShove.sizeBonus` adds sizes to an actor when checking which creatures it can grapple or shove. It and `flags.cat.grappleDrag.freeSizeOffset` are listed in DAE.
- `workflowUtils.specialItemUse` accepts `spellSlot` to use a spell without spending a slot.
- New `workflowUtils.restoreActionEconomy` clears the bonus action or reaction a use marked as spent.
- The troubleshooter requires midi-qol's Roll Saves Before Damage setting to be off.
- `tokenUtils.aimDestination`, `aimDestinationAs` and `teleportToken` accept `sightToken` to check sight from another token. Sight replaces the wall check whenever a vision source is used.
- Summon follow-up targets have a Choose option that lets the user pick from the creatures in range.
- Compendium summons have an Owner Picks option that sends the creature picker to the summoner's owner.
- `compendiumUtils.getSpell` accepts `rules` to prefer a spell written for that rules version.
- Settings menus built on CAT's settings menu ask to reload when a changed setting has `requiresReload`.
- A disable condition entry prefixed with `!` disables the effect while its actor lacks that status.
- Disable conditions are checked when an item with them is added to an actor.
- New `toolsUpdated` called event runs when an actor's tool proficiencies change.
- New Enable Sound FX client setting, off by default, plays the sounds set on CAT animations and generics for that user.
- Every registered animation without its own sound option has Sound, Impact Sound and Sound Volume options.
- Sounds are skipped while CAT Animations is off or defers to AA/BLFX, and when their Sequencer database path is not registered.
- New `animationUtils.playSound`, `soundAvailable` and `clearUnavailableSounds` play or check a sound file or Sequencer database path.
## Bug Fixes:
- Summon placement and removal run their animation callbacks.
- Monster-specific automations no longer match items without an NPC owner.
- A spell created by dnd5e for an automated item's cast activity receives its automation.
- Uses cancelled before rolling no longer leave the bonus action or reaction marked as used.
- Cancelling a summon's creature picker refunds the use, its bonus action or reaction, and ends its concentration.
- Ally follow-up targets no longer always include the summoner.
- Dialogs with a selection budget can't be confirmed while over it.
- Crosshair range boundaries no longer stay on the canvas after placing.
- Effects disabled by equipped armor or shields update when that equipment is added already equipped or deleted.
- Teleports ignore walls that only block movement. Requiring sight without token vision checks sight-blocking walls instead.
# 0.1.10 Release:
## Update Notes:
- New Base Weapon restriction for alternate attributes matches the attacking weapon's base item.
- `tokenUtils.displaceToken` accepts `userId` so another user aims the destination crosshair.
- Summon entries have Token Scale, Lock Rotation and Token Ring options.
- New Third-Party Reactions setting. When off, reactions and optional bonuses offered on behalf of another creature are skipped. Pass entries opt in with `thirdParty: true`.
- The Troubleshooter requires midi-qol's condition rules, unless Automated Conditions 5e is active.
## Bug Fixes:
- A summon cast by a player is known to every client, so dropping it to 0 hit points prompts the Gamemaster and recasting it is not blocked by a summon that no longer exists. Deleting a dismiss-at-0 summon's token at 0 hit points dismisses it.
- Mass apply no longer fails on compendiums with more than 99 updatable items.
- The prompt timer no longer runs on Medkit, Mass Apply, Troubleshooter and export dialogs. Dialog configs accept `timer: false`.
# 0.1.9 Release:
## Update Notes:
- Requires dnd5e 6.1+, midi-qol 14.7 and DAE 14.6.10.
- `number` configuration options accept `min`, `max`, `step`, `integer` and `positive`. The CatKit shows a slider when `min`, `max` and `step` are set, or `min` and `max` with `integer`.
- New `grappleEnded` special duration. The effect ends when the grapple between its bearer and its source ends, by escape, release, death or incapacitation.
- Moving while grappling a creature costs 1 extra foot per foot, unless the creature is two or more sizes smaller (or Tiny under 2024 rules). The `flags.cat.grappleDrag.freeSizeOffset` actor flag waives it for creatures up to that many sizes larger than the mover.
- Scales an automation registers are written to the class or subclass when its item is added to an actor, not only when it is applied through the CatKit.
- Manual Rolls Rich Context describes each roll in a sentence and colours names by disposition.
- Manual roll prompts show the save DC when midi-qol would show it.
- Players' pending manual rolls appear in midi-qol's waiting list, where the Gamemaster can Roll, Minimum or Maximum them.
- Manual roll prompts have outcome buttons again.
- New Who Fulfils Rolls setting: Player, Gamemaster or Both.
- Same-type damage dice merge into one input across die sizes.
- New Prompt Timer setting adds a countdown to every CAT dialog and roll prompt.
- New Failed Save quick condition.
- Class feature automations no longer match NPC monster features.
- CAT window and dialog footers are ordered cancel, then neutral actions, then confirm. Confirm buttons fill the row and every footer button tints red, blue or green on hover.
- Yes/No and OK/Cancel dialogs and settings menus show icons on their buttons. Enter still confirms.
- Cancel in a CAT settings menu closes it without saving.
- CatKit Save and Save & Close share the footer equally.
- The mass apply prompt reads Cancel and Confirm.
- Export Settings and Import Settings move to the Troubleshooter's Options tab.
- Items whose magic is unavailable count as inactive and lose their magical bonus on rebuilt damage.
- Magical auras and regions skip antimagic creatures and stop while their source is in antimagic.
- Creatures with the system's No Reactions effect count as having used their reaction.
## Bug Fixes:
- `rollUtils.damageRoll` passes `configured` through to the roll. A damage roll rebuilt from an already scaled critical hit no longer doubles its dice a second time.
- An attack whose `attackRollComplete` pass removes every hit now finishes as a miss instead of waiting for a damage roll.
- Escape Grapple used from a macro returns when the escape finishes instead of waiting until it times out.
- Panel walls can be closed into a loop: clicking an existing panel end reached by one panel from another end places the connecting panel, and ties go to the latest panel.
- `dialogUtils.selectDie` labels each die group with its damage type and icon.
- Grapples with extra conditions no longer fail to start.
- A grapple whose grappled effect is prevented no longer leaves the grappling effect on the grappler.
- Writing a scale that already exists on the class or subclass no longer adds a duplicate scale advancement.
- Advantage and disadvantage prompts for checks, saves, skills and tools group their options under Advantage and Disadvantage, with a prompt line and room for long names.
- Workflow events run on rolls made right after the world loads, instead of only once CAT finishes loading weapon and tool lists.
- CAT chat cards follow the interface theme when it differs from the application theme.
- The prompt timer is readable in light theme.
- Gamemaster-fulfilled manual rolls roll digitally when the Gamemaster closes the prompt or disconnects.
- Warnings on a player client with no Gamemaster connected no longer overflow the call stack.
- The Gamemaster's copy of a roll prompt follows the Roll Total entry mode.
- Roll Total entry counts formula modifiers such as `floor()`.
- Changing one target's damage no longer changes every target's raw damage.
- Damage entries CAT adds carry the record the damage card needs.
- Looking up the activity behind an effect no longer fails on items with a cast activity.
- `workflowUtils` damage modifiers work out hit points the way midi-qol does.
- Summons on another scene are no longer dismissed by their leash.
- The Troubleshooter drops midi-qol's removed Replace Default Activities setting.
## API Update Notes:
- New `workflowUtils.rerollKeepDamage` rolls a workflow's damage rolls a second time and keeps the higher total or asks which to keep. The set not kept shows as discarded dice on the chat card. `count` limits it to the first rolls, and manual rolls are supported.
- `dialogUtils.selectDie` takes `damageTypes` and only offers dice from rolls of those types.
- `tokenUtils.grapple` takes `bonus`, added to the grappler's skill check when no DC is given.
- New `itemUtils.isMagical`.
- New `itemUtils.attachCastActivity` copies a cast activity onto an item for a chosen spell. The activity is removed when its parent effect is deleted.
- API break: `workflowUtils` roll helpers drop `consumeUsage`, use `consumeResources` instead.
- API break: `tokenUtils.getDistance` returns Infinity when the tokens cannot be measured.
- New `effectUtils.applyNoReactions` and `actorUtils.hasNoReactions`.
- `documentUtils.getBaseEffectData` marks effects from spells and magic items as magical.
- New `workflowUtils.refundUse` refunds a use's consumption.
- `workflowUtils.applyDamage` takes `properties`.
- Automations can register a `featType`, also accepted by `getAutomationByIdentifier`.
# 0.1.8 Release:
## Update Notes:
- New `formula` configuration type. The CatKit shows the system's formula input and refuses a formula that does not parse. `deterministic: true` also refuses dice.
- Aura radius and value, summon bonuses and summon counts use the formula type.
- Document property formulas share the formula type's field and its invalid formula message.
- `effectUtils.createEffects` passes `effectOptions` to the creation for the user's own documents too, not only through the GM, so `keepId` works either way.
- Generic config options can take `showIf`, a function of the generic's current values. The CatKit hides the option when it returns false.
- A CatKit opened before CAT finishes loading automations says so, and refreshes once loading is done.
- API break: `tokenUtils.getDistance` drops `convertToFt` and always returns feet. Distance helpers take feet and convert to the scene's grid units themselves. This covers `tokenUtils.findNearby`, `slideToken`, `teleportToken`, `displaceToken`, `aimDestination` and `movementSpent`, `crosshairUtils.aimCrosshair` (including `crosshairsConfig.size`), `drawPath` and `horizontalReach`, `summonUtils.placeSummon` and `placeSummons`, `regionUtils.createPathRegions` and the path drawing tool. Callers that passed scene units must pass feet.
- API break: `genericUtils.convertDistance` moves to the new `distanceUtils`. It uses the system's length units, so 5 ft is exactly 1.5 m. Units the system doesn't define count as feet. New `distanceUtils.toFeet` converts back.
- New helpers read a document's own distance and return feet: `activityUtils.getRange` and `getTemplateSize`, `itemUtils.getRange` (value, long and reach), `actorUtils.getSpeed` and `getSense`, and `workflowUtils.getRange` for midi-qol's measured range.
- New helpers take feet for scene geometry: `distanceUtils.toPixels`, `toGridSpaces`, `fromGridSpaces` and `measureDistance`, `tokenUtils.measureMovement` and `heightAboveFloor`, `regionUtils.createRegionLight`, and a `height` option on `regionUtils.createPathRegions`.
- New `dialogUtils.distanceDialog` offers distance buttons in feet, labeled in the scene's units.
- On metric worlds, applying an automation through the CatKit or dropping an automated item converts its ranges, reach, areas and its effects' plain-number speed and sense changes to meters. An item only converts once.
- On metric worlds, effects created through `effectUtils.createEffects` convert the same way.
- Enchantments convert range changes to the enchanted item's units.
- Pushes and pulls round to the nearest whole grid space, with at least one space for any nonzero distance.
- On gridded scenes, a range in feet rounds to the nearest whole grid space, with at least one space, so an adjacent creature is within 5 feet on any grid. This covers `tokenUtils.findNearby`, aura radii, crosshair and drawing ranges, reach checks and the new `tokenUtils.isWithinDistance` and `distanceUtils.isWithinRange`. Gridless scenes compare feet directly.
- Aura radii, the Weapon Mastery Push buttons, summon activity ranges and region per-distance triggers follow the scene's grid units.
- `tokenUtils.aimDestination` highlights the spaces in `allowedPoints` while aiming.
- Cleave's weapon reach, grapple reach, sense ranges in obscured regions, summon activity ranges and the Minimum Base Range restriction read the document's own units.
- Range alternate attribute bonuses are in feet and convert to the range's units.
- Manual Rolls entry mode and rich context are world settings.
## Bug Fixes:
- `crosshairUtils.aimCrosshair` results carry the token's elevation, so teleports to an aimed space no longer fail with "elevation must be a number".
- Monster feature automations only match their own monster. A character's feature never picks up a monster's automation of the same name.
- Grapple and shove size check macros receive the check's identifier and size in `data`. They received nothing, so a macro could not tell a grapple from a shove.
- `compendiumUtils.getDocumentByName` no longer fails with a server error on Item compendiums.
- Manual roll Roll Total entry has no lower bound, so negative totals are accepted. Dice Total and per-die entry no longer floor a 0 minimum to 1.
- Tool options carry their tool type.
## API Update Notes:
- New `actorUtils.hasTools`: whether the actor has one of the given tools, as a tool item or a check activity on another item.

# 0.1.7 Release:
## Update Notes:
- Summons have a One creature choice. The user picks a single entry, or a single profile of a summon activity. Entries can have a Label for that choice.
- Summons have a Dismiss Activity. Using it dismisses the item's summons.
- Mass apply has Switch All Sources and Switch All Rules. Switching rules applies the 2014 or 2024 automation where one exists.
- Activities can add Adjust Darkness Level, Modify Movement Cost and Suppress Weather behaviors to their placed areas. The activity CatKit's Placed Region tab lists and edits an activity's region behaviors.
- The Backup Compendium setting offers module Actor compendiums as well as world ones, except CAT and CPR compendiums. Backups warn when the chosen compendium is locked.
- A marker shows above the hotbar for GMs while a Development Tools setting is on. Clicking it opens those settings.
- Added Czech localization. (Thanks Lethrendis)
## Bug Fixes:
- Patch dnd5e 6.0.x bug, removed in 6.1.0: Activities remember their range, activation, duration and target after their chat card is created.
- Pushed and pulled tokens stop short of a space another token occupies.
## API Update Notes:
- `tokenUtils.teleportToken` and `tokenUtils.aimDestination` take `allowedPoints`, a list of token centers the destination must match.
- `compendiumUtils.getDocumentByName` and `automationUtils.getCompendiumDocumentByName` take an optional `rules` option, and only match documents with those rules.
- New automation config type: `documentMap`. Each row is a name linked to a document, with an optional count. Set `documentType` to limit drops, and `count: true` to show the count.

# 0.1.6 Release:
## Update Notes:
- New setting: Weapon Mastery. CAT applies the mastery property chosen for a weapon attack, for player characters by default.
- New setting: Advanced Weapon Proficiency. Advanced weapon types only offer their masteries to characters with an Advanced Weapon Proficiency feature. (Grim Hollow)
- When CAT or a module that requires it needs a newer version of a dependency, warn the GM.
- The Troubleshooter lists required module versions at the top of Required Settings, and its startup card flags outdated ones.
## Bug Fixes:
- `workflowUtils.completeActivityUse` and `completeItemUse` follow midi's fast-forward settings again unless `fast` is set.
## API Update Notes:
- Weapon attacks fire the `weaponMastery` called event before their mastery applies. Macros get `workflow`, `masteries`, `hit` and `missed`, and can add or remove keys in `masteries`. CAT applies the built-in keys and any custom masteries.
- Custom macros can define weapon masteries. A custom macro that returns `{mastery, label, reference, macro}` adds the mastery to the system's list, and CAT runs `macro` with `workflow`, `hit` and `missed` when an attack uses it.
- `cat.api.registerMastery` adds a mastery. A mastery's `genericConfig` gives it per-weapon config.
- `applications.SettingsMenuBase` takes a `namespace` and `langPrefix` for another module's settings menu, and `subMenus`: menu keys shown as buttons that open a nested settings menu.
- `genericUtils.notify` takes `permanent`, which keeps the notification until it is dismissed.
- Movement events pass the token's `origin`.
- `MenuApp` has `number` and `multiSelect` input types. Settings menus show `Number` settings as number inputs and `Array` settings with `choices` as multi-selects. `choices` can be a function.
- Added `workflowUtils.expandAttackCriticalRange`, `workflowUtils.addTargetAC`, `workflowUtils.removeAttackDisadvantage`, `workflowUtils.rerollDamageDice`, `actorUtils.setBonusActionUsed`, `actorUtils.confirmBonusAction`, `actorUtils.isMasteryEnabled`, `itemUtils.canUseMastery` and `itemUtils.getMasteryLabel`.

# 0.1.5 Release:
## Update Notes:
- Animation Priority is renamed CAT Animations and has a new Off choice.
- An effect's Disable Animation checkbox also stops its CAT apply and remove animations.
- Automation Sources has a Use Recommended button and a Mass Apply checkbox per source, off by default for content sources such as the PHB and DDB Importer.
- Mass apply never replaces class items from a content source.
- After mass applying a compendium, CAT offers to search it first.
## Bug Fixes:
- Configure Compendiums hides automation module compendiums even when opened during startup, and saving keeps entries it does not show.
- Tool checks post their chat message and apply roll options set by automations, such as advantage.
## API Update Notes:
- Added `itemUtils.getBaseWeaponLabel`. It returns the system's label for a base weapon key.
- `animationUtils.getModuleAnimations` is replaced by `animationUtils.getModuleAnimationNotices`, which returns the notice text.
- `constants.massApplyExcludeSources` is replaced by `constants.contentSources`.
- Added `effectUtils.createItemEffect`. It creates an item's effect on an actor with config values stored on the effect, readable after the item is consumed.
- Summons have a `sourceItem` getter: the item that created the summon, or the item of the activity that did.
- Added hit die roll passes, descriptor key `hitDie`: `situational`, `bonus` and `post`. `situational` can set `options.maximize`, `minimum`, `parts` and `multiplier`.

# 0.1.4 Release:
## Update Notes:
- CAT posts a welcome card to the GM once per world, with a link to the Coven's Discord and the guided tours. Modules can post their own with `cat.api.postWelcome`.
- Added guided tours: Applying Automations, Automation Sources and CAT Settings. They are also listed in Tour Management.
- Placed region activities have a Target Filter, an Effect Targets disposition and a Region Created trigger.
- Creatures moved into a region by the same movement roll its activity together.
- New setting: Auras Only in Combat. Auras apply their effects and triggers only on scenes with a started combat.
- Aura effects for every affected actor are written in one batch.
- The troubleshooter warns the GM at startup when Monk's Wall Enhancement has one-way doors enabled or Argon - Combat HUD has Target Picker enabled. It can turn either setting off.
- Teleported followers whose spot is behind a wall or out of sight pick their own spot. The rest move together.
- Automations can list other identifiers they also match.
- New special duration: Tool Rolled: Any tool. It removes the effect after any tool check.
- Summons have a Follow-Up Consume option.
- User-facing text says "compendiums" instead of "packs".
## Bug Fixes:
- Condition resistance and vulnerability use the ability of a check activity or tool instead of the skill or tool default.
- The CatKit no longer updates an item that was removed from its actor, or a cached spell whose source spell changed.
- Applying an automation to a class keeps its level and spent Hit Dice instead of resetting them.
- Optional roll bonuses no longer fail on items with no activities.
- Optional damage bonuses use the damage type of the first damage roll.
- Aura effects update when a combat with no linked scene starts or ends.
## API Update Notes:
- Added `tokenUtils.floorBelow`. It returns the `{elevation, level}` a token lands on when it drops straight down.
- Added the called event `heroicInspirationSpent`. It runs when an actor's Heroic Inspiration goes from on to off.
- Added the combat pass `preInitiative`. It runs for an actor before its initiative roll is built. Combat macros also receive `combat`.
- The `preGrapple` grapple pass data has `advantage`. Setting it rolls the grappler's contested Athletics check with Advantage.
- `tokenUtils.grapple` takes `conditions`, extra conditions applied with the grapple.
- `tokenUtils.teleportToken` takes `followerRange`.
- Added `itemUtils.getWorldItemsByFlag` and `itemUtils.deleteWorldItemsByFlag`.
- Registered automations take `aliases`, read from `flags.cat.automation.aliases` in automation compendiums.
- Placed region data takes `filter`, an aura filter macro, and `effectDisposition`.
- Regions with `flags.cat.spellWard` set to a spell level are spell wards. Region and aura effects from spells of that level or lower, cast from outside the ward, skip creatures inside it. Check them with `regionUtils.isSpellWard` and `regionUtils.isSpellWarded`.

# 0.1.3 Release:
## Update Notes:
- Requires midi-qol 14.6.1 and DAE 14.6.1.
- Added automatic character backups.
  - An Actor CatKit's new Backups tab can manually back up or restore an actor.
- Script macros in the Macros compendiums can now replace registered macros directly.
- Compendium pickers show each compendium's source and sidebar folder path.
- Hidden activities show the CatKit icon on item and actor sheets, including Tidy5e, for GMs.
- Added setting: Hide Hidden Activities on Actor Sheets. Off by default. Item sheets always show them.
- New special durations: Damaged by Source or Ally and Damaged by Source's Ally.
- Added `combatTurn` disable condtion in the Effect CatKit. Enables the effect only during the actor's turn.
- Damage type pickers group types into Physical, Elemental and Other.
- Damage type prompts can offer "Don't ask again this combat" or "this cast".
## Animations:
- Added setting: Animation Priority. Choose what plays when an item has a CAT animation and Automated Animations or Boss Loot FX also animates it: CAT (default), the other module, or both.
  - CAT blocks Automated Animations and Boss Loot FX Premium's automatic animations for the item.
  - The other module skips the CAT animation when Automated Animations or a Boss Loot FX macro animates the item.
- CatKit animation options and the troubleshooter warn when Automated Animations or Boss Loot FX also animates the item.
## Summons:
- New generic macro: `summon`. It creates, places, recalls and moves summons from an item or activity.
  - Summons can be picked from the monster compendiums by creature type, subtype, name, CR or CR tier, or chosen against a budget.
  - Each summon entry can override its count, disposition, size, items, actor data and follow-up activity.
  - Summons can turn hostile when their spell ends, replace earlier summons and stay within a maximum distance of the summoner.
## Areas and Regions:
- New path drawing tool for wall spells: straight or free lines, closed shapes, rings and panels, with a side picker and a live preview of the creatures each part covers.
- Placed areas can attach to the caster's token and follow it.
- Area activities can make their effects depend on the area. The effects end when the creature leaves or the area ends.
- New area trigger: Moved, with an optional per-distance count.
- Auras have an Enter on Create option. Turn it off so creatures already in range when the aura appears do not count as entering.
- Regions can give ranged weapon attacks that pass through them disadvantage or make them miss.
- Regions can reduce damage of chosen types that passes through them.
- New region passes: `moved`, `panelBroken` and `damageThrough`. `moved` runs once each time a region moves or changes shape, including attached regions following their token.
## Bug Fixes:
- An activity's macros no longer replace its item's macros of the same pass.
- A linked actor with several tokens on a scene runs its scene, nearby, level and every-turn macros once.
- Aura enter, exit and once-per-turn triggers count a linked actor once, whichever of its tokens moves.
- Dismissing a summon removes the areas and effects that depended on its effects.
- Once-per-turn area activities no longer hit the cast's own targets again in the same turn.
- Summon features that match the caster's DC or attack bonus use the spellcasting values when the spell does not come from a class.
- Third party optional bonuses no longer add costs to local bonuses during validation.
## API Update Notes:
- `dialogUtils.selectDamageType` accepts `remember` and `rememberKey`. Added `dialogUtils.clearRemembered`.
- Added `constants.damageTypeGroups` and `constants.getDamageTypeGroup`.
- Added `effectUtils.endConcentration`.
- Added `actorUtils.spendHitDice`.
- Added `compendiumUtils.getPackOrigin` and `compendiumUtils.getPackLabel`.
- Added `crosshairUtils.drawPath`.
- Added `regionUtils.createPathRegions`, `reshapePathRegion`, `deletePathWalls`, `addWallPanels`, `breakWallPanel`, `tokensOnPath`, `pathBand`, `pathSegments`, `containsPoint`, `trimPath`, `subtractShapes`, `getPlacedRegions` and `addRegionTimer`. `spreadAroundCorners` accepts a circle to spread from.
- Added `summonUtils.makeDependentOnParent`.
- Added `tokenUtils.getGrappled`. `teleportToken` accepts followers, and `swapTokens` can play an animation.
- `workflowUtils.syntheticItemRoll`, `syntheticItemDataRoll`, `syntheticActivityRoll` and `syntheticActivityDataRoll` accept `fast`. With `fast: false`, a roll sent to another client waits for that player instead of timing out.
- `documentUtils.setFlag` and `automationUtils.setGenericConfigValue` work on activities.
- Added `actorUtils.addExhaustion`, `effectUtils.getSceneEffects`, `rollUtils.maximizeRoll`, `workflowUtils.getDamageDealt` and `compendiumUtils.getFilteredActors`.

# 0.1.2 Release:
## Update Notes:
- Added setting: Placed Area Visibility. Areas placed by activities are drawn on the Regions layer only by default.
- Removed special durations that midi-qol already provides.
- Added setting: Recharge Player Abilities. Rolls recharge for non-NPC abilities at the start of their turn, which the system only does for NPCs.
- Teleports aimed with a crosshair only allow spaces the token can see, including across levels.
- On scenes with levels, teleports, displacements and summon placement offer any other level with a floor in reach.
- Fix Description Enrichers moved from the Automation Sources menu to the General menu.
- Mass apply splits its confirmation into Characters, NPCs and Other.
- Mass apply on a locked compendium copies it into a new or existing unlocked compendium.
- Added the Troubleshooter, opened from the Help settings menu or the stethoscope button on CatKit and mass apply windows.
- The Discord button copies the report and opens the CPR Discord.
- The GM is whispered a chat card at startup when required settings are wrong or a defunct or incompatible module is active.
- Export Data on a sidebar entry asks whether to strip descriptions.
- Display Debug Logs and Display Event Data are off by default.
- The warning for having both JB2A modules active moved from a notification to the Troubleshooter.
## Bug Fixes:
- Players can recall and dismiss their summons without the Delete Tokens permission.
- Auras only count tokens on the active scene, the scene the GM is viewing, and scenes with a started combat. Linked tokens left on other scenes no longer grant or receive auras.
- Special durations triggered by attacks, saves and damage expire at that step of the roll.
- Forced movement no longer spends a token's movement.
- Saving settings keeps automation sources registered unless they are disabled, matching startup.
- CatKit dropdowns stay attached to their field when the window moves.
- The Quick Conditions window's close, Cancel and Ok buttons work.
- Manual rolls skip midi's automatic successes and failures.
- Manual rolls in Roll Total mode subtract the modifier for dice inside functions, so hit dice no longer add CON twice.
- Crosshair range boundaries match the scene's diagonal rule.
- Clicking a crosshair on an invalid space is refused and aiming continues.
- Aiming a crosshair minimizes open windows and restores them afterwards.
- Animations warn once per session when Sequencer is missing or outdated, instead of failing silently or erroring.
- `tokenUtils.getDistance` uses midi's `getDistance`, so distances follow midi's Distance Measurement setting and match its range checks.
## API Update Notes:
- Added `workflowUtils.addAttackRollPart`, `animationUtils.meetsRequirement` and `animationUtils.getCredits`.
- Effect animation `create` and `delete` macros receive `{activity, sourceToken}` as a fourth argument.
- Animations can require `jb2a_patreon`. The `JB2A_DnD5e` requirement is met by either JB2A module.
- `tokenUtils.teleportToken` and `tokenUtils.displaceToken` accept `elevation` and `level`.
- Added `tokenUtils.aimDestination`, `tokenUtils.canSeePoint` and `tokenUtils.reachableSurfaces`. `tokenUtils.teleportToken` takes `requireSight`, on by default.
- Added `crosshairUtils.horizontalReach`. 3D range is measured with core's grid rules, height included. `crosshairUtils.aimCrosshair` takes `getElevation` and `ringElevation`, passes the destination to validity functions, and returns its `elevation`.
- Event pass constants have JSDoc describing their prefixes, arguments and return values.
- Added `cat.api.registerTroubleshooterCheck` and `cat.api.registerTroubleshooterChecks`. A check is `{id, section, group, run, fix}`. `run` returns rows of `{status, label, detail}`.
- `Logging.addMacroWarning` writes a WARNING entry to the Troubleshooter's Logs tab, and player warnings are also sent to the GM's log. It takes `{notify, format}`.
- Renamed `Logging.addMacroError` to `Logging.logMacroException`. CAT calls it when a macro throws. Macros log with `addMacroWarning` and a `notify` level instead.
- Added the `catLogEntry` hook, called for every warning and error entry.
- Added `documentUtils.exportDocument`, `documentUtils.stripDescriptions` and `genericUtils.dateStamp`.
- `crosshairUtils.aimCrosshair` takes a TokenDocument only.
- `DialogApp.dialog` accepts `config.anchor` `{x, y}` to open at a point.
- CatApp windows can declare `headerButtons`.

# 0.1.1 Release:
## Update Notes:
- Requires dnd5e 6.0 or later, midi-qol 14.6.0 or later, and DAE 14.6.0 or later.
- Uses dnd5e 6 and core v14 features in place of CAT's own: armor class, senses, status effects, light levels, region movement paths and level-aware line of sight. Devil's Sight grants token sight.
- Combat events run from core's turn handling on the active GM. Rewinds and skipped turns no longer fire turn events, except turns skipped for defeated combatants.
## Bug Fixes:
- Region effects apply when a region is placed, created or moved, and pass-through triggers follow the token's actual path.
- Summons follow their owner's initiative reliably and copy the caster's spell attack correctly.
- Effects disabled by armor stay disabled through status changes.
- Rolls requested from other players and synthetic rolls return complete, correct results.
- Manual rolls with advantage or disadvantage use the die you enter.
- Manual rolls detect summon and NPC initiative from the roll's `roll.type` instead of its flavor text.
- Applying an automation picks from every source by priority and keeps the item's class.
- Distances on metric scenes are reported in feet.
## API Update Notes:
- The `ACFormula` and `ACAbility` alternate attributes add their formulas to dnd5e's native armor class formulas. CAT no longer calculates armor class itself.
- Combat events come from `Combat` turn wrappers, and their macros receive core's turn context.
- Workflows aborted during preItemRoll or preambleComplete refund their consumption. Set the `keepConsumption` workflow property to keep it.
- `workflowUtils.applyWorkflowDamage` takes `itemCardUuid`. `rollUtils.requestRoll` returns a `D20Roll` when another user rolls. `activityUtils.getDuration` returns seconds.
- Added `effectUtils.durationToSeconds`, `automationUtils.sortByPriority`, `dataUtils.setOrigin`, `regionUtils.spreadAroundCorners`, `regionUtils.getArea`, `regionUtils.isBetweenTokens` and `workflowUtils.getConfigActivity`.
- CAT wraps `DAE.doActivityEffects` so effects on synthetic items still apply under DAE 14.6.

# 0.0.9 Release:
## Update Notes:
- This is the last version compatible with dnd5e 5.x.
- Fixed a startup error when indexing compendiums: `Cannot create property 'rules' on number`.
- A tab's icon is colored when that tab holds content.
- Added a CatKit entry to context menus everywhere a CatKit can be opened: the Item, Actor and Scene directories, the scene navigation bar, compendium entries, compendium packs, and item, activity and effect rows on sheets.
- Added a light theme.
- Added Related Automations to the CatKit. It lists the automated documents nested under the one you are editing, each opening its own CatKit.
- Added special duration: Dealt damage. The effect is removed once its actor deals damage to another creature.
- Added setting: Fix Description Enrichers. When an automation update keeps an item's existing description, bare `[[/damage]]` and `[[/save]]` enrichers are rewritten from the item.
- Configuration options that repeat a label are grouped under a subheading derived from their shared key prefix.
- Every CAT window can be resized from a corner grabber, and remembers its position and size.
- Manual rolls use CAT's damage artwork, matching the icons the bonus and damage dialogs already used.
- Manual rolls: damage dice of the same type and denomination are shown as a single box, and that box accepts either a total or the individual dice (`5,6`).
- Manual rolls: each damage group names what granted it, and its damage type, in a tooltip. The damage type no longer takes up room in the group's label.
- Mass apply shows counts for up to date, available and out of date, each listing the items it counted on hover. Up to date items are listed, unchecked, when another source could be applied to them.
- Mass apply works on compendiums. A locked pack refuses, and a pack belonging to a module or the system asks first, since updating that package overwrites whatever was applied.
- Opening a CatKit on a document in a locked compendium warns that changes will not save.
- Reworked the dark theme.
- Reworked the document property editor.
- The Generic tab icon is marked when a nested document carries a generic, not just the document itself.
- Rebuilt auras. The active GM writes each aura as a real effect on the tokens inside it, and only rewrites it when a token crosses the aura's edge or the aura changes. Effects left behind while the GM was away are corrected on load.
- Auras keep working on scenes no one is viewing. Walls block an aura only on the scene the GM is viewing.
- Added the `aura` generic macro, moved from CPR. It puts an aura on an item, activity or effect. It covers radius, dispositions, creature types, statuses applied by the source, disabling statuses, walls, separate ally and enemy effects, a stacking value, enter, exit and turn activities, and an optional filter macro.
- The optional bonus dialog disables and dims any bonus that can no longer be afforded beside the bonuses already chosen.
- Manual rolls show the flat modifier on dice groups without a damage type.
- A sheet's CatKit header control is colored by automation status, like its context menu entry. A scene reports the lowest status among its tokens' actors.
- The Registered Macros tab only counts macros picked in its list. A macro bound under a different ruleset than it was registered for is shown as that macro.
- Related Automations labels each nested document by type when one document holds more than one type.
- Combobox labels are trimmed, and the remove button on a multi-combobox chip has no border.
## API Update Notes:
- `automationUtils.getAutomationStatus` accepts any document.
- `automationUtils.isUpToDate` accepts an already-resolved `automation`.
- `genericUtils.notify` accepts `progress` and returns the notification
- `workflowUtils.bonusDamage` accepts `source`, naming what granted the damage. It is stored as `options.cat.source` and shown as attribution on manual rolls.
- Added `constants`: `contextMenuHookNames`, `activationTypeOptions`, `activityTypeOptions`, `sizeOptions`, `spiritTypeOptions`, `auraTriggers`, `auraMembershipKeys`, `auraActorKeys`, `auraItemPaths`.
- `constants` option lists, `itemProperties`, `physicalItemTypes`, `triggerTypes`, `usableItemTypes` and `weaponTypes` are getters. Read them without calling them.
- Removed `AuraEvent`. Auras are indexed by `lib.Auras` from the `descriptor` pass of a registered generic's `aura` event. The `aura` event's `filter` pass is the only aura pass a macro can bind.
- `constants.auraHookNames` lists the hooks the aura engine listens to.
- Event distances are measured the first time a trigger reads them.
- Swapped the order of D20 events `bonus` and `optionalBonus`. `bonus` is now the final event in which the roll can be changed and should be used for rerolls.
- Added utils:
  - `activityUtils`: `getCheckDCModifiedActivityData`, `getRecoveryPools`
  - `actorUtils`: `isWounded`, `hasStatusFromActor`, `getLevelOrCR`
  - `automationUtils`: `getMedkitChildren`, `getCatConfigKinds`, `getAnyAutomationStatus`, `getAutomationTree`, `countDescendantGenerics`, `isSelfAutomation`, `getOriginConfigValue`
  - `compendiumUtils.getDocumentsBySlug`
  - `dialogUtils`: `getSpellSlotOptions`, `selectLanguage`
  - `folderUtils.getActorsInFolder`
  - `itemUtils`: `getSpellAttackBonus`, `addDamageBonus`
  - `rollUtils.replaceD20`
  - `tokenUtils`: `canSense`, `movementSpent`, `swapTokens`, `getNonSightModes`
  - `uiUtils`: `storedWindowPosition`, `applyStoredWindowPosition`, `rememberWindowPosition`, `toggleDetached`, `onToggleDetach`, `isDetached`, `detachContext`
  - `workflowUtils`: `getScaledDuration`, `rollConfiguredSource`, `specialItemUse`, `removeTargets`, `getSaveSource`
- `documentUtils.getEffectByIdentifier` accepts `sourceActor`, matching only effects whose origin activity belongs to that actor.
- `$activity.dc` in a `flags.midi-qol.OverTime` change resolves to the origin activity's save DC when the effect is created. Without a save activity on the item, it falls back to the origin activity's spellcasting DC.
- An optional bonus for a spell cast through another feature's activity costs that activity's uses rather than a spell slot, and cannot be upcast.
- `tokenUtils.teleportToken` accepts `options` and passes them to the animation's macros, so a teleport animation's own config now reaches it.
- JSDoc added across `automationUtils`, `workflowUtils` and `documentUtils`.
## Bug Fixes:
- Mass apply on a level covered every token on the scene rather than the tokens on that level.
- A manual roll showed a roll's flat modifier against every damage group sharing its damage type, so a dagger's `+3` appeared three times.
- The manual roll input flashed a focus ring on the way in and out.
- The optional bonus scaling slider stopped one level short of the highest spell slot or affordable step.
- Manual rolls ignored a capitalized damage type in a dice flavor, so `1d8[Radiant]` was labeled with the weapon's damage type.
## API Bug Fixes:
- `actorUtils.isBloodied` was defined but never exported, so calling it threw.
- Class scales resolve from subclass items, not just class items.
- A `rules: 'all'` scale now matches on both 2014 and 2024 actors.
- Region macros never ran for a region placed by anything other than a spell. Cast data is defaulted rather than partially written, and a trigger that is alone in its group is no longer entered into the overlap contest it cannot win.
- `automationUtils.getAnimationConfig` passed its arguments through in the wrong order, so no animation config stored on an item ever resolved.
- The CatKit wrote a macro's animation config to a path nothing reads, so the values neither displayed nor applied.
- The CatKit re-injects registered scales when its config is saved, so changing a class or subclass identifier moves the scale.
- `tokenUtils.canSense` treats an empty sense list as no senses. MidiQOL treats it as no filter.
- Third party bonus requests no longer ask you to approve your own decision when the bonus belongs to an actor you own.
- `workflowUtils.completeItemUse` and `completeActivityUse` no longer throw when MidiQOL declines the use and returns nothing.
- Summoned items no longer throw when the summoning spell was granted by a feat rather than a class.
- `dialogUtils.selectDialog` and `numberDialog` localize their input label.
- `SummonsManager.moveSummon` no longer throws for a summon without a token.
- An optional bonus's formula tag refreshes when one of its extra inputs changes.
- A save activity whose DC used neither an ability nor spellcasting threw when it had no available abilities.
- A critical hit no longer throws for a damage bonus granted by an effect.

# 0.0.8 Release:
## API Update Notes:
- The automation registry can now differentiate between duplicate identifiers, such as 'channel-divinity' from cleric and paladin. See `itemUtils.getAdvancementSourceKey`.
- Added utils:
  - `activityUtils`: `correctSpellLink`, `getConsumptionModifiedActivityData`, `getSaveDCModifiedActivityData`
  - `actorUtils`: `addFavorites`, `removeFavorites`, `getCR`, `getBestSave`, `getBestSkill`, `getBestTool`, `getItemByIdentifiers`, `setReactionUsed`
  - `automationUtils.getSourceName`
  - `compendiumUtils`: `getDocumentUuidByIdentifier`, `getEnabledCompendiumIds`, `getSpell`, `getSpellUuid`, `selectActor`, `selectSpellFromLists`
  - `dialogUtils.selectSpellSlot` replaced with `dialogUtils.selectSpellSlots`
  - `effectUtils`: `getImageConfig`, `pushImageChanges`
  - `itemUtils.createItems`
  - `itemUtils.getSourceClass` replaced with `itemUtils.getAdvancementSourceItem`
  - `itemUtils.getSourceClassIdentifier` replaced with `itemUtils.getAdvancementSourceKey`
  - `regionUtils.getActivity`
  - `rollUtils`: `contestedRoll`, `requestRoll`, `resolveManualRolls`, `shouldFastForward`
  - `tokenUtils`: `canSee`, `getLightLevel`, `grapple`, `grappleShoveSizeCheck`
  - `workflowUtils`: `applyDamage`, `addMacroConditions`, `getMacroConditions`, `spendScaledCost`
- Added `constants.weaponTypes`
- The `targetSituational` macro pass is now available for checks, saves, and tool rolls.
- `dataUtils.buildEffectData` accepts `avatarImg`, `tokenImg` and `imgPriority`.
- `documentUtils.getBaseEffectData` accepts `system`, for `system.changes`.
- `documentUtils.getEffectData` carries `activityUuid`.
- `dialogUtils.selectDocumentDialog` accepts `checked`. `selectTargetDialog` and `selectAmount` accept `requireTotal`.
- `genericUtils.notify` forwards Foundry's `format` option.
- `rollUtils.rollDice` gains an opt-in `manual` flag.
- Added effect special durations: `turnStart`, `turnEnd`, `madeAttack`, `castSpell`, `damaged`
- Optional bonuses are collected once per spot rather than once per dialog phase. `phase` is now a `D20Bonus` constructor option and `RollBonus.withInputs` adds dialog subinputs.
- Region activities can set the core region visibility with `flags.cat.placed.region.coreVisibility`.
- Cast activities are relinked to the first match in the configured spell compendiums when an automation is applied or updated.
## Update Notes:
- Actor CatKit: added document properties.
  - Condition Resistance/Vulnerability: now applies on checks, skills, and tools.
  - Feature Resistance: `flags.cat.FR.identifier`
  - Feature Vulnerability: `flags.cat.FV.identifier`
  - Feature Immunity: `flags.cat.FI.identifier`
  - Feature Failure: `flags.cat.FF.identifier`
  - Use an activity identifier, e.g. turn resistance: `flags.cat.FR.turn-undead | custom | wis`.
  - All of the above are now shown in MidiQOL's roll attributions on chat cards.
- Item CatKit: added Spell Range Bonus document property.
- Effect CatKit: added disable conditions and a `zeroHP` special duration.
- Optional Bonus Dialog: added a damage type picker, critical hit rules, and phases for before and after knowing a D20 result.
- The mass apply feature now prompts a review of the documents to be updated.
- Automation version can now be changed in the CatKit on compendium documents. Reload the world to update the automation registry.
- Added a grapple system, including events for size check, apply and escape. Start a grapple with `tokenUtils.grapple`.
- Effects can override an actor's portrait and token image by priority, restored when the last one is removed.
- Effect CatKit: added a Turn group to the special duration picker.
- Tokens with a `devilsSight` or `truesight` sense range are no longer blinded by darkness.
- CatKit: select options are localized and a blank option sorts first.
- Activity CatKit: added Spell Identifier document property for cast activities.
- Item CatKit: the Configuration tab shows a notice when an automation has no options.
## API Bug Fixes:
- Fixed registry for custom automation compendiums. (Thanks Darsh)
- `workflowUtils.isSustainedRoll` no longer incorrectly flags standard spell or cantrip casts.
- `workflowUtils.modifyDamageAppliedFlat` caps reductions to remaining damage instead of remaining HP. (Ported from CPR 1.5.47).
- Condition resistance and vulnerability can work with conditions applied programmatically if the workflow is marked with `workflowUtils.addMacroConditions`.
- `itemUtils.unhideActivities` implements its `favorite` option, as does `rehideActivities`.
- `DamageBonus` falls back to the actor's roll data.
- Summon item updates preserve the source actor's items and accept inline item data.
- `crosshairUtils` compensates for token width against a caller supplied fudge distance.
- `tokenUtils.moveToken` no longer stops forced movement and teleports on creatures in the path.
## Bug Fixes:
- Fixed max counter for `selectAmount` dialog input.
- Effect special durations `damagedByAlly` and `damagedByEnemy` can now be used together.
- Fixed a crash with saving throws on MidiQOL overtimes. (Thanks Skyl3lazer)
- Fixed class scale duplication when an automation is applied.
- Alternate Attribute for damage roll modifiers will work without also using an alternate damage formula.
- Manual damage rolls resolve before the `damageRollComplete` pass.
- Outdated Sequencer and duplicate JB2A notifications render as warnings.
- The Compendiums menu lists packs from packages that are also automation sources.
- The Compendiums menu sorts a pack into the Spells tab when most of its contents are spells.
- The D&D Beyond Importer integration no longer throws when its compendium settings are not registered.
# 0.0.7 Release:
## API Update Notes:
- Added a combined optional bonus dialog. Choose from all bonuses available for a roll and request bonuses from allies.
- The multi-combobox now supports token ping and highlighting.
- Added utils:
  - `activityUtils`: `hasDefaultIcon`, `hasDefaultName`, `getDefaultDamageRolls`
  - `effectUtils.resetDuration`
  - `automationUtils.getCompendiumDocumentByName`
  - `dialogUtils.selectScaledDocument`
  - `rollUtils`: `replaceRollShowDiscarded`, `setTotalWithBonus`
  - `workflowUtils.updateTargets`
  - several confirm dialog helpers for different localized prompts
- New dialog inputs: formula display, slider, request.
- The smite event pass has been removed in favor of using the optional bonuses dialog.
## API Bug Fixes:
- `documentUtils.getSavedCastData` now correctly checks for ActiveEffect instead of Effect as the document name.
## Bug Fixes:
- Alternate Attribute for class spellcasting bonuses now displays attacks on the character sheet correctly.

# 0.0.6 Release:
## API Update Notes:
- Added utils: `compendiumUtils.getDocumentByName`, `workflowUtils.applyWorkflowDamage`, `workflowUtils.bonusAttack`, `workflowUtils.modifyDamageAppliedFlat`.
- Added disable conditions for active effects, stored in an array at `effect.flags.cat.disableCondition`. Statuses or equipped armor can disable effects. Not yet available in the Effect CatKit.
## Bug Fixes:
- Target passes in workflow events are now triggered properly.
- The manual roll resolver auto-rolls blank inputs rather than taking the minimum.
- The short and long rest buttons on group actors no longer crash if items are present on the sheet.
- Aura events correctly track the source and targets for the aura.
- Aura events correctly evaluate blocking statuses and respond to changes.

# 0.0.5 Release:
## Update Notes:
 - Added equipment special durations to the Effect CatKit.
 - More alternate attribute system additions added, such as AC handling.
 - The effect CatKit can now assign animations to effects theat will play then they're created or deleted.
 - Many util functions have been ported from CPR.
## Bug Fixes:
 - Fixed query registration.
 - Fixed up to date checks on automations.
 - Fixed cast data not being correctly used for roll events.
 - Fixed region effects being correctly handled.
 - Quick Conditions no longer breaks other menus.
## API Update Notes:
 - Added VAE support to the create effects helper.
 - Added unhide activity support to the create effects helper.
 - Added a dataUtil for preparing effectData.
 - Automations can now require their source to be a specific type.
 - Added a smite pass to the roll event to more easily handle automations that act like the smite spell.
## API Bug Fixes:
 - Item and called event macros can now properly be registered.
 - Skill, check, save, and tool events properly pass their hook data.
 - Bonuses to skill, check, save, and tool macros no longer get thrown out.
 - Fixed doCreate effect event to catch all effect creation methods.

# 0.0.4 Release:
## Update Notes:
- Added more fields to document alternate attributes.
- Dialogs without inputs are now centered.
- Added none option to animation selection for item configs.
- Jsdocs added to many helpers.
- Integrated sources such as the DMG, 5E System, and PHB will no longer be used in the actor mass updater.
- Updated macro autocomplete integration.
## API Update Notes:
- Added catForce as a movement type, this movement type is for forced movement via macros.
- Movement events now have information about if the movement was a teleport and it's action type.
- Added selectEffect as a config option.
- automationUtils.getAutomationByIdentifier now has an excludeSources option.
- automationUtils.getAnimationConfig added.
- automationUtils.getResolvedAnimation added. This helper is useful for using using registered animations via the API.
- documentUtils.getEffectData added. Returns the effectData from on an item with the duration and origin properly set. Useful for macros.
- Updated effectUtils.createEffects to be able to add macros to created effects without having to directly modify flags.
- When using the bulk automation registration, the all rules will used as a fallback.
- Added dataUtils.setRules and dataUtils.setIdentifier. These helpers are useful for when you want to add an identifier or rules to the data of a document in a macro.
## API Bug Fixes:
- Macros on inactive effects will no longer fire.
## Bug Fixes:
- Removed unnecessary roll patch.
- Fixed CatKit automation lookup.
- CatKit shows correct colors for no automation found now.
- Called embedded macros let you type in the called macro pass now.
- Sync embedded macros should now work properly.
- Added more special durations to the effect CatKit.

# 0.0.3 Release:
## API Update Notes:
- Added teleportToken, slideToken, and displaceToken to tokenUtils. Currently these count as token moves (and use up your turn movement), but this will be improved upon soon.
- Added aimTeleport, preTeleport, postTeleport, displace, and slide as movement event passes.
- Improved macro autocomplete handling for summons API.
- Added getDependencies to activityUtils and itemUtils. This will return any items that an activity or item is set to consume.
- Added setWorkflowProperty and getWorkflowProperty. Small helpers to pass data between workflow passes.
- Added getCriticalFormula to rollUtils. Returns the critical formula for the passed in formula.
- Added bonusDamage to workflowUtils. Addes bonus damage to a workflow.
- Added addMacroWarning for logging. Macros can make use of this to log warnings that will eventually be available in a troubleshooter application.
- Adjusted registerAutomationCompendium API function to handle versioning for legacy, modern, and all.
- itemUtils.getSourceClassIdentifier and itemUtils.getSourceClass now has an option to return the subclass instead of just the base class to an item.
- animationUtils.getAnimation now takes an object as the input, allowing you to directly pass in automationUtils.getConfigValue for an animation.
## API Bug Fixes:
- Fixes for documentUtils.getSavedCastData.
- Small fixes for Roll events.
- Fixes for tokenUtils.findNearby.
- Removed movedNear from the movement event, the move pass already handles movement near a token as well.
- Updating an item works correctly in compendiums now.
- Automations with scales now properly get applied to the source class when an item is updated.
- Fixed itemUtils.getEquipmentState.
## Bug Fixes:
- Class bonuses show up in the document properties instead of config.
- Automation configs now properly work.

## Bug Fixes:
- Actor medkit should actually function now.

# 0.0.2 Release
## Update Notes:
- Initial Release

# 0.0.1 Release:
## Update Notes:
- Testing Release
