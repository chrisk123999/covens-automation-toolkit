# What is Coven's Automation Toolkit (CAT)?
Coven's Automation Toolkit is an API module that provides framework and utilities for high-automation games using Midi-QOL. This module is intended for module developers and macro writers to use to make premade automations. This module does not provide premade automations, however this module is a dependency for other modules that do. However, CAT does provide the interface to apply and configure automations provided from premade modules. This interface is called the Cat Kit.

## The Cat Kit 
CAT adds a button to the title bar/3-dot menu of document sheets called the Cat Shield
<img width="30" height="30" alt="shield-cat-solid" src="https://github.com/user-attachments/assets/45ad97ed-d252-4437-9b53-790f37d4606f" />. This button is used to access the Cat Kit, an interface to apply automations and configure available settings for those automations. The Cat Kit is available on Activities, Actors, Effects, Items, and Regions, and the features available vary by document type.

### On Items

<img width="600" height="345" alt="ItemCatkitCore" src="https://github.com/user-attachments/assets/315b5baf-11f2-4e08-9e13-4a5053ef547d" />
<br>

*Core Item Sheet*

<img width="600" height="165" alt="ItemCatkitTidy" src="https://github.com/user-attachments/assets/9c875f29-1197-4839-a80b-ea151f3ac973" />
<br>

*Tidy Item Sheet*

The Cat Kit on an Item Sheet's title bar will be colored based on it's status. Clicking it will open up the Item Cat Kit.<br>

<img width="700" height="762" alt="ItemCatkit" src="https://github.com/user-attachments/assets/82b3a84c-9323-4d89-b906-996e742647e2" />

The Cat Kit will show information about the item, if there's an available automation, if it is up to date, and allows you to choose which automation is applied. There are multiple tabs available depending on the type of document. To apply an available automation, you only need the main info tab. Items with automations that have configurable properties will have a configuration tab. More information on generic features, embedded macros, registered macros, and document properties can be found elsewhere in the wiki.<br>

### On Actors

<img width="740" height="286" alt="ActorCatkitCore" src="https://github.com/user-attachments/assets/43fa6661-23e3-4e5c-ac62-fdd20cf49406" />
<br>

*Core Actor Sheet*

<img width="740" height="278" alt="ActorCatkitTidy" src="https://github.com/user-attachments/assets/be1e359a-f201-4cd2-877d-a55e7ee66eb7" />
<br>

*Tidy Actor Sheet*

The Cat Shield on an Actor's title bar will open the Actor Cat Kit.

<img width="788" height="762" alt="ActorCatkit" src="https://github.com/user-attachments/assets/fcce0780-501c-4931-9d29-d45b33885a01" />

The actor Cat Kit allows the mass application and updating of automations. Automations will be applied based on priority set in the `Automation Sources` menu in the CAT settings, however most users will use the default setting. Automations are also matched to their rules (2014 or 2024) and can be updated within the mass apply window.

## The Settings

CAT has a lot of settings, most of which are for optional features or modifying automation & document sourcing. Every setting has a brief description of what it does. It is recommended to only turn on settings as needed. Please do not turn on every setting without knowing what they add.

<img width="780" height="680" alt="CatSettings" src="https://github.com/user-attachments/assets/242737b9-3c83-4da2-af96-6d5dee98b44e" />

## Next Steps

These are the main places you will be interacting with CAT directly. To get set up for the first time, check the getting started guide [here](https://github.com/chrisk123999/covens-automation-toolkit/wiki/Getting-Started).

CAT does not provide automations. For premade automations, install modules that depend on CAT, like [Cauldron of Plentiful Resources](https://github.com/chrisk123999/chris-premades#readme).

API documentation can be found [here](https://github.com/chrisk123999/covens-automation-toolkit/wiki/Using-the-API).
