# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project does **not** adhere to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Measure templates can be shared via collections in the marketplace.

### Changed

- Measures are now managed in the editor of the trainer map instead of a separate window.
- New exercises no longer contain a default measure category; the default measures are available as templates in the collection "FüSim Digital Feuerwehr 2026".
- Deleting a measure category now also deletes the measures it contains, and the last category can be deleted as well.
- Default values for `DFM_DB_USER` and `DFM_DB_NAME` are changed to `fuesim-digital`.

### Fixed

- Importing exercises with a state prior 63 now results in alarm groups to not be wronly limited to 0.
- The label of the "Sammlung entfernen" button in the collection management modal is now also readable when hovering over the button.
- When a vehicle movement is blocked on the map, the vehicle now return to the correct location.

## [1.0.0-rc.3] - 2026-10-04

### Added

- Documentation on simulated regions and their behaviors is now available.
- Trainers can pause progression for all patient in an exercise. Pretriage is not affected.

### Changed

- Extend patients export for IVENA MANV with correct PZCs.

### Fixed

- On longer pages, messages were shown outside the viewport.
- When a new vehicle with automatic numbering (#) is added to an exercise, the names of personnel and materials are updated as well.
- The view button of elements cards shown in the marketplace now actually opens the element's details view instead of the duplicate modal.
- Attributes of elements in the marketplace (e.g. name, image) are now properly validated.

## [1.0.0-rc.2] - 2026-08-13

### Added

- A simple ticket system allows tickets to be assigned to patients. A patient who has a ticket assigned shows a ticket icon above them on the map. Tickets do not affect the exercise logic (i.e., patients can be loaded into vehicles and sent to hospitals regardless of their ticket status).
- Trainers can edit the timers and tasks of technical challenges and their templates. Trainers can edit user generated content of technical challenges.
- A default element collection with fire department related content for users to start building fire department scenarios.
- Trainers can upload technical challenge templates which were created using an external editor.

### Fixed

- The help link in the footer now works.

## [1.0.0-rc.1] - 2026-07-28

### Added

- Organisations were introduced for managing content together with other users. It's possible to manage several organisations and invite other users to them.
- Exercise element collections were introduced to manage and share exercise elements (e.g., vehicles, alarm groups, etc.) outside of exercises.
- With technical challenges, it is now possible to include dynamically changing situations like technical rescue or fire extinguishing. To solve them, participants can assign personnel and give them pre-defined tasks. Currently, there are two premade technical challenges. This feature will be extended with an editor in a later software version to enable trainers to create their own challenges.
- Measures were added to allow trainers to configure several global actions that participants can take (e.g., giving a status report, drawing a danger zone, requesting additional units).
- Organisations were introduced for managing content together with other users. It's possible to manage several organisations and invite other users to them.
- A marketplace feature has been introduced to manage and share exercise elements (e.g., vehicles, alarm groups, etc.) outside of exercises in so-called collections.
- With technical challenges, it is now possible to include dynamically changing situations like technical rescue or fire extinguishing. To solve them, participants can assign personnel and give them pre-defined tasks. Currently, there are two premade technical challenges. This feature will be extended with an editor in a later software version to enable trainers to create their own challenges.
- Measures were added to allow trainers to configure several global actions that participants can take (e.g., giving a status report, drawing a danger zone, requesting additional units).
- There is now a banner that is displayed when the application is unable to start properly, informing the user about potential causes.
- New participants joining a parallel exercise after it started now get fast-forwarded to be in sync with all other participants.
- Users can now export all their user-related data when logged in.
- Exercises and exercise templates can be exported from the exercise manager.
- It is possible to export all exercises/exercise templates in an organisation as a ZIP file.

### Changed

- Menu items in header are now in a more logical order.
- The parallel exercise overview page is now structured with tabs.
- Exercises, exercises templates, and parallel exercises are no longer coupled to a user, but to an organisation. Each user therefore has a private organisation for their personal content.
- When participants view scoutables, this is tracked and shown to the trainer with a green speech bubble/magnifying glass. Also, the information appears in the log.

### Fixed

- Elements are now only marked scoutable once their name or content is specified, and can be marked as not scoutable again.
- Show exercise import validation error messages in a readable format.
- Exercise instances in a parallel exercise are now created based on the state the exercise template was in when the parallel exercise was created.

## [0.17.1] - 2026-07-28

### Added

- Add informational banner to the landing page.

## [0.17.0] - 2026-06-30

### Added

- Names of new vehicle are automatically numbered using a counter per vehicle template. This can be en-/disabled using the '#' placeholder in the default name.

### Fixed

- Complete exports (including history) of exercise templates are now permitted.

## [0.16.0] - 2026-06-23

### Changed

- Anonymous exercises are automatically deleted, if they are unused for a configurable amount of days.

### Fixed

- Locking the map zoom now also disables zooming in by double clicking/tapping on the map.
- Participants, who are restricted to a viewport can again see all vehicles that arrive in their viewport. Due to a bug, vehicles were invisible if the vehicle status display or load times were used in an exercise.

## [0.15.0] - 2026-06-15

### Added

- Vehicles can have load times per patient. While a patient is being loaded into the vehicle, it cannot be moved or transferred and no second patient can be loaded at the same time. Load times can be configured per vehicle template and can be disabled globally. While the load time is running, a countdown is shown above the vehicle.

### Changed

- Replace `fuesim-manv.de` links with `fuesim.digital`
- Help pages are linked in landing page footer

### Fixed

- The naming has been unified to use "Alarmgruppe" instead of a mix of "Alarmgruppe" and "Alarmierungsgruppe".

## [0.14.0] - 2026-06-11

### Added

- Trainers can configure whether participants can use the button to completely load a vehicle. To ensure backwards compatibility, loading a patient into a vehicle will for now still automatically load all personnel and material, independent from whether the button is active.
- Trainers can configure whether related elements such as the personnel of a vehicle should be highlighted when one of the elements is selected. Highlighting can be turned off, activated for trainers only (default, matches previous behavior), or activated for both trainers and participants.
- In the parallel exercise overview, a button to copy the participant link to the clipboard has been added.

### Changed

- Trainers now have access to the 'Einsatzübersicht' in Exercises and Exercise Templates.
- Clients now automatically rejoin the exercise with the same view and role when disconnecting due to network issues/reloads.
- Participants no longer see a button to export the current exercise.

### Fixed

- The server no longer crashes on startup when using `DFM_USE_DB=false`
- The server no longer freezes when creating a new exercise from a template with `DFM_USE_DB=false`
- Add missing entries in release notes
- Fix some links in documentation
- Trainers can now drag elements from the sidebar onto the map on touch devices as well.
- Stored exercises that changed are no longer corrupted on server restart.

## [0.13.1] - 2026-06-01

### Fixed

- Previously created templates are now correctly recognized as templates when editing.

## [0.13.0] - 2026-06-01

### Added

- Add documentation for most features and integrate it with the software.
- Zooming the map via touch input can be disabled by both trainers and participants per device. This helps preventing accidental zooming if multiple participants are working on a single device simultaneously.

### Changed

- In the client overview table, the following has been renamed for more consistency: 'Rolle' to 'Modus', 'Ansicht' to 'Kartenansicht', 'nicht zugewiesen' to 'Gesamte Karte'.
- Exercises can be directly created when editing exercise templates.
- Templates can be directly deleted when editing them.

### Fixed

- Creating a parallel exercise with many (>10) exercise instances no longer slows down the server significantly.
- Massively reduce the server start up time with many exercises.
- Old exercise exports don't fail the validation anymore
- Exercises can no longer be accidentally started from the simulation overview.

## [0.12.1] - 2026-05-21

### Fixed

- Deleting exercise templates which have exercise instances doesn't crash the server anymore.
- Malformed database entries are no longer created when an exercise import fails.

## [0.12.0] - 2026-05-17

### Added

- Map tile servers can now be selected from a list of suggested servers
- Alarm groups can now be sent when preparing an exercise template.
- Vehicles in transfer can now be managed when preparing an exercise template.

### Changed

- Extend patients export for IVENA MANV with new fields (e. g. location).
- Docker Images are now pushed exclusively to GHCR. Images on Dockerhub are no longer updated. If you're selfhosting and still using the `digitalfuesimmanv/dfm` image, please switch to `ghcr.io/hpi-sam/fuesim-digital`.

### Fixed

- `DFM_UPLOAD_LIMIT` values are now correctly applied again, after a bug in version 0.11.0
- The vehicle status display now uses the correct visible status of a patient. Thus, after a patient that has been triaged by personnel on the map, the color determined in this triage is used.
- Permissions for multiple actions around simulated regions that were mistakenly allowed for participants have been changed to trainers only.
- The exercise map now fits on mobile device screens
- Vehicles inside a simulated region can now be properly selected again
- Vehicles inside simulated regions are now shown inside the "operations detail view"
- Exercise instances that are part of a parallel exercise no longer get paused when all participants have left, i.e. due to connection issues. This ensures that all instances stay synchronized.

## [0.11.1] - 2026-04-30

### Fixed

- Migrating old exercises failed in some cases and was very slow.

## [0.11.0] - 2026-04-24

### Added

- Provide CSV export for patients to import them into IVENA MANV.
- Enable users to login with SSO via an OpenID Connect providers.
- Restricted Zones can be used to limit the number of vehicles that can be placed in a specific area. The restrictions can be applied per vehicle template.
- Vehicles on the map have an indicator that shows the number of occupied and total patient slots. This indicator is disabled by default and can be enabled for an exercise. Optionally, the indicator is drawn in the status color of the most urgent patient in the vehicle.
- Add exercise manager to allow logged-in users to manage their own exercises and exercise templates.
- Alarm groups can now be limited to a maximum number of activations. When the limit is reached, the alarm group cannot be sent anymore.
- Docker images are now also available on GHCR.
- Add a new role "Einsatzübersicht" ("operations detail view") that simulates the view of a tablet device used by operation commanders on site
    - Add view to manage on-location vehicles in operational sections
    - Add overview map with 3D view and on-location-vehicles as well as in-transfer-vehicles list
- Add scoutable elements: Patients and map images now have a new tab "Erkundung" for scouting information. Trainers can edit rich text for scoutables and toggle visibility for participants.
    - Add an indicator to scoutable elements on the map, which leads directly to the scouting tab.
    - Add some presets for simple bystanders and scoutable elements (tab "Erkundung" in the map editor).

### Changed

- Improve hints for exercise settings.
- Add hints for transfer point settings.
- The Docker image of the software has been redesigned, including the following breaking changes:
    - TLS handling has been dropped from the image. Please use a separate reverse proxy for TLS. The variables `DFM_ENABLE_SSL`, `DFM_ENABLE_HSTS`, and `DFM_FORCE_NEW_SSL_CERTS` have no effect and the container only accepts connections on port 80.
    - With the removal of TLS handling, the application container does not need a volume any longer. The variable `DFM_PERSISTENT_DATA_PATH` has been removed.
    - The `DFM_UPLOAD_LIMIT` variable now supports custom units. For the previous behavior (megabytes), please append a "m" suffix.
    - Assets have to be mounted to `/usr/local/app/frontend/assets/about` (dropped `dist/digital-fuesim-manv` from the path).
    - Several other internal changes to the container, especially the nginx configuration. If you relied on overwriting config files for your setup, please review the code diff.
- Show large, non-dismissable modal if the connection to the server got lost.
- Add modal for inviting participants and trainers via QR codes.
- Participants and trainers are now consistently called "Teilnehmende" and "Übungsleitende", respectively, in the frontend.
- Exercise keys are now consistently called "Übungs-PIN", "Teilnehmenden-PIN" and "Übungsleitungs-PIN" in the frontend.
- Use PostgreSQL 18 as default database. Please ensure to update your production database.

### Fixed

- Viewports are now consistently called "Ansicht" in the frontend and some other incorrect usages of "Einsatzabschnitt" have been corrected.
- The map is now visible again in replay mode.
- Participants can now only use the emergency operations center if the exercise is running.

## [0.10.0] - 2025-12-08

### Added

- Trainees can mark patients for transport priority. Those patients show a red outline around their popup.
- Participants can now be assigned to an emergency operations view, allowing them to send alarm groups and write public messages to the emergency operations center log.
- The emergency operations center log now differentiates between public messages and private messages only visible to trainers.
- From the simulated region pop-up, a visual overview of all objects inside the region can be opened as a modal.

### Changed

- The design of the map editor has been slightly updated: It consumes less space and is more consistent.
- Some texts shown in the frontend have been added or reworded to be easier to understand.

### Fixed

- Sending an alarm group with a higher first vehicle count than total alarm group vehicles is now handled gracefully.
- Fixed a bug where different clients might see different behavior of the simulation when they're using different locales.
- Name of material is shown in the material popup.

## [0.9.0] - 2025-09-23

### Added

- In the patient popup, there is a now a tab with a QR Code of the patient identifier. It is also
  possible to set custom QR code contents for each patient to support complexer systems.
- Berliner Feuerwehr is now mentioned as member of the project consortium.
- There is a dedicated view for "interface signallers" to participate in an exercise with simulated regions. Interface signallers can request information from simulated regions on behalf of the incident command and forward instructions back to the simulated regions.

### Fixed

- When moving an element on the map fails, the element will now be moved back to its previous location
- The transfer overview now uses the names of the personnel types instead of their internal abbreviations
- When requesting the transport progress while there are no regions to manage the transport of, the report now correctly reports zero patients instead of crashing

## [0.8.1] - 2025-04-29

### Fixed

- Imports of exercise once again can be performed in the frontend
- Material and Personnel from vehicles that were sent trough an alarm group can now be interacted with again

## [0.8.0] - 2025-04-14

### Added

- this software has now a license (with some exceptions), see LICENSE-README.md
    - the software includes a file with third party acknoledgments, a license.html and the docker container will include a git archive of the source code downloadable in zip format
    - new npm run commands for licensing (third party acknowledgements) and creating source code archive
- Add possibility to export only templates from an exercise and import them in another one.
    - Patients, vehicles, and image templates can be selected.
    - Imports can either overwrite existing templates or be added to the exercise.
- Vehicle templates can now be edited, added, and deleted from within an exercise.
- Users must confirm terms and conditions to join an exercise.

### Changed

- Updated dependencies for further development. This change does not affect the behavior of the software.

## [0.7.1] - 2023-07-10

### Added

- Patients can be identified with an unique ID
    - The ID is assigned to every patient automatically
    - The ID consists of a 4 digit number incremented for each patients
    - Optionally, a prefix for the IDs can be set
    - The ID is shown in the patient popup, the simulation overview, statistics log entries and for hospital patients
- There is a new image for NAW vehicles.

## [0.7.0] - 2023-05-30

### Added

- Statistics can now also be restricted to simulated regions.
- Add functionality to create logs for statistics.
- Add a button that allows trainers to move the map to any coordinates of their choice.
- Log entries are now displayed on the statistics page and can be filtered.
- Log entries are being generated for the following actions:
    - Publishing, accepting and marking radiograms as done.
    - Accepting or denying resource request radiograms.
    - Vehicle and Patient addition and deletion
    - AlarmGroup sent
    - Addition of elements to transfer
    - Edit or pause of transfer
    - All configuration of the simulation
    - Addition of elements to simulated regions
    - Connection and disconnection of transfer points and hospitals
- Log entries are being generated for the following occurrences:
    - Completion of transfer
    - Treatment status changes.
    - Completion of the transfer of patients of one category
        - Either in one region or in all regions managed by one behavior
    - Vehicle transfer, loading, unloading and occupation changes.
    - Visible status changes of patients.
    - Treating personnel changes for patients.
- By clicking on a log entry or a chart, a marker will be shown in the chart at that time. The log entry list scrolls to that time.

### Fixed

- Errors in reduction of the tick actions no longer crash the backend.

## [0.6.0] - 2023-05-17

### Added

- Added a new favicon.
- 2 new events related to patient transport have been added to the simulation.
- Selected material, personnel and vehicles are now highlighted on the map.
    - When material or personnel is selected, the corresponding vehicle is highlighted as well.
    - When a vehicle is selected, the corresponding material and personnel are highlighted as well.
- A generic catch-all hospital is present in every exercise and cannot be deleted.
- The reports behavior can generate reports on the counts of transferred patients per triage category.
    - These reports either cover a single region or all that are managed by the same transport management.
- The reports behavior can generate event-based reports when the last patient of a triage category has been transferred to a hospital.
- A new transfer to hospital behavior uses arriving vehicles that are reserved for transport by an occupation and transfer the most urgent patient to a hospital.
- A new simulated region preset for transport management is available in the frontend.
- A new manage patient transfer to hospitals behavior is responsible for distributing vehicles to multiple simulated regions to transfer patients to hospitals.

### Changed

- Add behaviors button now opens towards the top.
- Simulated regions can now send patients to any hospital. The hospitals tab was removed.
- The default order of behaviors is now vaguely chronological.
- Resource request radiograms now store whether they have been accepted or denied. This is also displayed in the frontend.

### Fixed

- Removed the id property of events.
- Dissolved a livelock in treatment assignment.

## [0.5.1] - 2023-05-09

### Fixed

- Queries for the current number of patients and the current treatment progress won't be answered by the treat patients behavior if there is no leader of the requested simulated region.
- The frontend for the treat patients behavior hides the "assigned personnel" column not only in the `unknown` but also the `noTreatment` phase.
- The diff link in the changelog for v0.4.0 now refers to the correct tags.

## [0.5.0] - 2023-05-08

### Added

- There are now events for the removal of patients, vehicles, material, and personnel from simulated regions.
    - When personnel, material, or patients are removed, the treatments get reassigned.
    - When the leader is removed, a new one gets selected.
- The trainer editor now offers pre-configured templates for different kinds of simulated regions.
    - These templates come with different border colors.
- Simulated regions display their names on the map.
- There is now a button in the patients tab of a simulated region that removes the patient from the simulated region and places the patient on the map next to the simulated region (on the right hand side).
- Simulated regions and viewports display their names on the map.
- Vehicles now have a property to indicate their current occupation.
- The emergency operations center ("Leitstelle") now has an option to select a different destination for a specified amount of vehicles.
- Treatment progress falls back to no treatment when a leader is missing in the region.
- All vehicles in a simulated region can be managed with the new vehicles tab.
    - All operations from the vehicle popup (change name, load, unload) are available.
    - There is a detailed list of the personnel that belongs to the vehicle.
    - A list of patients that are in the vehicle is shown and the patients tab opens for details when clicking a patient.
    - Vehicles can be deleted or moved to the map.
    - Trainers can see the current occupation of a vehicle and cancel it.
- Simulated regions are prefixed with "\[Simuliert]" in the request target selection for the requests behavior.
- The patient, whose popup is open, is now highlighted.
- There is now a behavior that transfers patients. It has configurable load times and delay between transfers.
    - Its user interface can be used to transfer specific patients in specific vehicles.
    - Its user interface displays what vehicles are being loaded and what vehicles are waiting for transfer.
- Exercises can be started and paused trough a new button in the simulated regions modal, so the modal does not have to be closed to access the button in the toolbar.
- Changes of the treatment progress can now be reported automatically.
- The waiting times for vehicles that are getting loaded or are waiting for transfer are shown.
- There are now buttons in the patients and vehicles tabs that create and lead to a transfer behavior that is pre filled with the patient or vehicle.

### Changed

- Loading or unloading a vehicle from its popup does not close the popup automatically.
- Patient treatment sorts the patients by their UUID before triaging or assigning treatments in simulated regions. This way, the order of triage does not depend on the order the patients have been added.
- The load all into vehicle button in the vehicle popup is now visible to trainers only.

### Fixed

- For Tragetrupp vehicles, the load and unload buttons are now properly disabled.
- The patient status display now updates the pregnancy indicator properly.

## [0.4.1] - 2023-04-20

### Fixed

- Added a guard clause to handle exercises with radiogram actions containing incorrect uuids.
- Fixed deletion of invalid actions in the database.

## [0.4.0] - 2023-04-19

### Added

- There is now a display for how many different variations of a patient template exists.
- There is now a display for whether a patient is pregnant.
- The patient status display that visualizes the progression of a patient explains its icons via a tooltip.
- There is now a behavior that answers vehicle requests from other regions.
- There is now a behavior that automatically distributes vehicles to regions.
    - The types and optional limits of the distribution can be specified.
    - The behavior distributes the vehicles in rounds of one vehicle per category for every region every 60 seconds
- There is now a behavior to forward requests to other simulated regions or the trainees.
- There is now a radiogram for missing transfer connections and vehicle requests.
    - Radiograms for vehicle requests can also be answered in the user interface, whether they have been accepted or not.
- When personnel is missing during patient treatment in a simulated region, the reassign treatment activity now sends an event to notify the region about the shortage.
- A new behavior has been added to respond to personnel shortages by instructing the region to request new vehicles.
    - The priorities of vehicles to request can be configured in a new behavior tab.
- Development builds (the docker container with the `dev` tag) now show the commit hash they have been built from in the version number.
- The time until the next treatment recalculation for the automatic patient treatment is shown.

### Fixed

- New patients added to simulated regions during treatment are now also triaged and treated.
- When treatment is no longer secured, the displayed status is reverted back to lack of personnel.
- When the treatment status changes, personnel is reassigned immediately instead of after the next interval.

### Changed

- The icon for `C` (transport priority) in a patient status code has been changed to a road sign to be distinguishable from the icon for `D` (complication).
- `ConditionParameters.minimumHealth` and `ConditionParameters.maximumHealth` are now inclusive.
- Connected transfer points and hospitals are now listed in alphabetical order in the transfer popups.

### Fixed

- Dead/Black patients can now be treated (for the automatic triage to work), but they won't be treated after triage.

## [0.3.0] - 2023-03-27

### Added

- There are now radiograms, which can be used by the simulation to send messages to the trainees. These are generated automatically by an activity.
    - There is a radiogram for displaying the material count in a simulated region.
    - There is a radiogram for displaying the patient count in a simulated region.
    - There is a radiogram for displaying the personnel count in a simulated region.
    - There is a radiogram for displaying the vehicle count in a simulated region.
    - There is a radiogram for displaying the current treatment status in a simulated region
- There is a behavior responsible for creating and managing the activities which create radiograms
- In the large simulation overview modal, a column has been added to interact with radiograms.
    - It displays all radiograms, optionally filtered to those that are not done.
    - Radiograms can be accepted and marked as done.
- Behaviors can clean up the state when they are removed from a simulated region.
- There are now tests, that ensure that migrations do not fail

### Fixed

- "Leitstelle" was misspelled in the title of the EOC modal
- Transfer points do not change their connection upon arrival of a vehicle

## [0.2.1] - 2023-03-11

### Changed

- Revert previous change: Patients, vehicles, personnel and material inside a simulated region are now deleted, when the simulated region is deleted. For vehicles, personnel, and material, they will only be deleted if all that belong together are in the same simulated region.

### Fixed

- Exercises in which simulated regions are deleted no longer crash on import due missing patients in the tick action.

## [0.2.0] - 2023-03-10

### Added

- The popup of a simulated region now has five tabs: _Overview_, _Patients, \_Transfers_, _Hospitals_ and _Behaviors_
    - The _Overview_ tab allows setting the name of the simulated region and shows the current number of patients, vehicles, personnel and material
    - The _Patients_ tab lists all patients in the simulated region and allows inspecting their detailed information.
      When clicking on a patient somewhere else in the popup (e.g. in the treat patients behavior details), the patient will be shown in this tab.
    - The _Transfers_ tab allows setting up transfer connections from/to other simulated regions and/or transfer points
    - The _Hospitals_ tab allows setting up transfer connections to hospitals
    - The _Behaviors_ tab allows adding and removing behaviors from simulated regions, inspect their current state and customize their settings
        - For the assign leader behavior, the type of the currently assigned leader is shown
        - For the treat patients behavior, the current treatment phase is shown. Additionally the matching from patients to personnel is shown, including information on how many patients are treated by the same personnel at a time and the visible status and progression of the patients. There are also settings for how often the matching is recalculated and how long it takes to count patients.
        - For the unload arrived vehicles behavior, the unload duration can be set and all currently unloading vehicles are listed with their remaining time
- To manage exercises with a large amount of simulated regions easily, a large modal has been added that can be used to manage all simulated regions
    - Every simulated region popup shows a button to view the current simulated region in this modal
- Simulated Regions now act as transfer points, meaning that they can be start and destination of a transfer
    - Connection lines will be shown for transfer connections from/to simulated regions, too

### Changed

- Images are now stored in git and not git lfs anymore
- Patients, vehicles, personnel and material inside a simulated region are now deleted, when the simulated region is deleted. For vehicles, personnel, and material, they will only be deleted if all that belong together are in the same simulated region.

### Fixed

- Making a _Gruppenführer_ leader of a simulated region if the region already had a leader did not work. Now, if there already is a leader, better personnel (i.e. the old leader was not a _Gruppenführer_ but the new one is) will be chosen as new leader
- When a _Gruppenführer_ is leader of a simulated region, the treat patients behavior no longer stops working
- Errors in migrating exercises lo longer crash the backend
- If the history of an exercise cannot be restored, it is now dropped and the current state is used
- Actions that affect vehicles that are not fully loaded will now be removed in migrations, enabling the restoration of most of the history

## [0.1.0] - 2023-03-01

### Added

- A new team of contributors joined the project!
- Even better, we are happy to welcome a new partner: Johanniter Akademie NRW, Campus Münster der Johanniter-Unfall-Hilfe e.V. (JUH).
- Simulated regions are new elements on the map that behave similar to viewports.
    - They have a flexible simulation framework for defining behaviors.
    - These can contain personnel, vehicles, material and patients.
    - Several behaviors providing the following automatic behavior already exist (but can't be activated at the moment):
        - Let personnel leave their vehicle after arriving in a simulated region
        - Assign a leader for a simulated region
        - Count, triage and treat patients in a simulated region
- Added customizable pages for imprint and privacy notice.
- The frontend now displays the current software version and shows a feedback button on most pages.
- Added [CHANGELOG.md](./CHANGELOG.md), a [release and versioning guide](./README.md#releases) and release actions.

### Changed

- Elements that are dragged to the map can be deleted or added to a transfer point directly instead of having to drop and move them.
- Various internal refactoring:
    - Marked VS Code configs as examples.
    - Introduced uniform abstract representation for positions.
    - Added property for type distinction to all objects in the state.
    - Moved lots of functionality from `OlMapManager` to feature managers.
    - Improved pipeline and branch protection

### Fixed

- Moving the map no longer closes popups but they can be closed with ESC.
- Minor dependency updates
- Updated deprecated actions

## [0.0.0]

### Initial unstable release of Digitale FüSim MANV

[unreleased]: https://github.com/hpi-sam/fuesim-digital/compare/v1.0.0-rc.3...HEAD
[1.0.0-rc.3]: https://github.com/hpi-sam/fuesim-digital/compare/v1.0.0-rc.2...v1.0.0-rc.3
[1.0.0-rc.2]: https://github.com/hpi-sam/fuesim-digital/compare/v1.0.0-rc.1...v1.0.0-rc.2
[1.0.0-rc.1]: https://github.com/hpi-sam/fuesim-digital/compare/v0.17.1...v1.0.0-rc.1
[0.17.1]: https://github.com/hpi-sam/fuesim-digital/compare/v0.17.0...v0.17.1
[0.17.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.13.1...v0.14.0
[0.13.1]: https://github.com/hpi-sam/fuesim-digital/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.12.1...v0.13.0
[0.12.1]: https://github.com/hpi-sam/fuesim-digital/compare/v0.12.0...v0.12.1
[0.12.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.11.1...v0.12.0
[0.11.1]: https://github.com/hpi-sam/fuesim-digital/compare/v0.11.0...v0.11.1
[0.11.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.8.1...v0.9.0
[0.8.1]: https://github.com/hpi-sam/fuesim-digital/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/hpi-sam/fuesim-digital/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.5.1...v0.6.0
[0.5.1]: https://github.com/hpi-sam/fuesim-digital/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/hpi-sam/fuesim-digital/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/hpi-sam/fuesim-digital/compare/v0.0.0...v0.1.0
[0.0.0]: https://github.com/hpi-sam/fuesim-digital/compare/37bd43bc1beb4aa9ad597b1ac763dd71b5709737...v0.0.0
