## [Unreleased]

### Fixed

- Turning a use case on with 20 services watched says that there is no room for the camera program, instead of no longer watching the first one; turning one of several off needs no room.
- A camera program that was turned off stays off when the Raspberry Pi starts again, and doesn't take the chip there from a service that stood aside.
- Turning a use case on waits for a service that is slow to stop, and a command that takes too long says so.
- Settings changed while a use case is turned on stay.
- A service that fails, or a camera that goes, raises its alarm also while another one is known to be off.
- A record over 4096 bytes, such as many outlines or people in one frame, is no longer lost, and leaves no blank line in the log.

## [0.1.0]

First release.

### Added

- CPU, memory, temperature, throttling, power, fan, disk, network and camera of any Raspberry Pi over SSH, with nothing installed on it.
- The Hailo chip's load, memory and temperature (Hailo-10H).
- Services and their log, with a restart, and alarms in the Inbox.
- A toggle for each vision use case: the camera program gets the chip, and whoever had it gets it back.
