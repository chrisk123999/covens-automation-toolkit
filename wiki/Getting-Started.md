# Getting Started with Coven's Automation Toolkit for First-Time Users
  
## Installing Dependencies
FoundryVTT should automatically ask if you want to install any missing dependencies when you install CAT for the first time. However, sometimes modules fail to install or are for a newer version of the D&D System or FoundryVTT than CAT supports. A list of required dependencies and their minimum versions can be found [here](https://github.com/chrisk123999/covens-automation-toolkit#requirements--versions--).
  
_This is the most common issue with enabling the module_
  
## Dependency Settings

Midi QOL: _Workflow Settings -> QuickSettings -> **Full Automation: As few button presses as possible** is a good start_

CAT requires a certain amount of automation from the Midi-QOL settings in order to function properly. The CAT troubleshooter shows all required settings and has an option to automatically apply them.

### **FAQ:** *What if I want to manually apply damage myself, or have my players click to roll damage?*
- If you do not use the required settings, some automations may not work, and we will not be able to troubleshoot your issues without you having the required settings.
  
Once you have your settings ready, check the [home page](https://github.com/chrisk123999/covens-automation-toolkit/wiki) of the CAT wiki for information on how the module functions. If you are using this module because you want premade automations, checkout modules that use CAT like [Cauldron of Plentiful Resources](https://github.com/chrisk123999/chris-premades#readme). If you are using this module as a macro writer, start with the [Using the API](https://github.com/chrisk123999/covens-automation-toolkit/wiki/Using-the-API) page.

## How to use the Module
### For Individual Items
**When you are using modules that provide automations (like CPR)** the easiest way to use an automation on an individual item is to go through the item's [Cat Kit](https://github.com/chrisk123999/covens-automation-toolkit/wiki#the-cat-kit). The item's **identifier** must match the automation. Some items have different identifiers between DDBI, the SRD and the official D&D modules. While we use the DDBI items to develop, we alias the automations to match known differences from the SRD and official D&D modules. Automations are also matched by rules version (2014 or 2024), and when applicable, by item type or monster name.

<img width="580" height="232" alt="Identifier" src="https://github.com/user-attachments/assets/c7e50bfb-929a-45e6-a361-856c03ac836e" /><br>

This item has a yellow-colored Cat Kit because there is an automation available to apply. Clicking it will show the item Cat Kit, with a dropdown to select available automations matching the item's identifier and rules. Your preferred automation source will be preselected. Clicking the checkmark button will apply the selected automation to the item.

<img width="700" height="285" alt="UnappliedCatkit" src="https://github.com/user-attachments/assets/322e6b44-3a91-484c-b745-d2cb853cee6e" /><br>

The configuration tab of an item will have categories of customization options for an item. Most of these will be cosmetic, such as animations or Summons' names. Any options that change the functioning of an automation are considered "Homebrew" customizations ~~and are a different permission level, set in the Permissions settings menu of CAT~~. Players without permissions to change automations or configurations will be able to view them, but the inputs they do not have permission for will be disabled.<br>

Once the item has its automation applied, most automations will work without any further set up required. However, some automations may need compendium options to be selected in the CAT settings. CAT uses it's own API to function, and thus will not display any on use item or on use actor macros. As long as the Cat Kit is the intended color, the automation is applied.<br>

### On an Actor
The [Cat Shield](https://github.com/chrisk123999/covens-automation-toolkit/wiki#on-actors) on an actor's sheet will open the actor Cat Kit, which gives an overview of the automations on an actor. Most automations and generics figures will be configured on their item Cat Kit, not here. Clicking the `Mass Apply/Update` button will apply automations according to the source priorities in CAT's settings, or will update the current automation on an item. You can also navigate through an actor's automations by clicking on them in the lower field. <br>

<img width="788" height="762" alt="ActorCatkit" src="https://github.com/user-attachments/assets/68e7aa50-d906-4271-9640-8cda524e4391" /><br>

### With DDBI
CAT was design with DDBI in mind. Premade modules that use CAT like CPR are best used in conjunction with DDBI and importing characters through it from DDB.<br>

_For Characters:_ On the D&D Beyond Importer pop-up window, on the `Active Effects` tab, enable `Use effects from Coven's Automation Toolkit module?`. This will automatically replace features included in your sources.<br>
  
_For Monsters:_ In the compendiums sidebar tab, on the DDB Muncher popup window, enable `Use effects from Coven's Automation Toolkit module?...`. This will automatically replace monster features when munching them. You will need to Spell Munch before Monster Munch to include those features.<br>

_A Note on Compendiums:_ Premade automations may require pulling items from specified compendiums. These are best fulfilled with compendiums created by DDBI. Munching Items, Spells, and Monsters is highly recommended, as items imported by DDBI are the standard that CAT/CPR is developed off of, and will work best with.<br>
  
## CAT Settings
  
CAT's default settings are designed to be ready-to-go. However, if you use other automation or content sources, you may want to edit these settings:

### Configure Automation Sources

Standard automation sources are premades modules (CPR, GPS, MISC) then Midi sample items. You can also select your own compendiums with automated items. **You do not want DDB compendiums or official PHB/DMG/SRD etc modules selected**. You have already used those compendiums to build your characters. This menu is for automations only, not content. *Do NOT select other sources just to add more to the list!*.

<img width="560" height="366" alt="AutomationSources" src="https://github.com/user-attachments/assets/1c83edc9-6317-4f83-a993-e6ab6cf26acf" />

### Configure Compendiums

These compendiums are used when an automation needs an item, such as when the All-Purpose Tool automation adds a cantrip to your character sheet. You want compendiums with **content** and **automations**. Use the DDB compendiums after munching with automations. When using the PHB/DMG/SRD, it it recommended to use the compendium Cat Kit to duplicate and automate the compendium. This is most important for spells.

<img width="560" height="429" alt="Compendiums" src="https://github.com/user-attachments/assets/d784bc4e-9863-4776-9f35-982500b9b2a6" />
