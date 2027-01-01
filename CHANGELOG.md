# Changelog

## v1.9
Safety update, please install it. Found by a full code review.
- Only one change at a time. In older versions, changing the current right after the voltage could send the old voltage again
- The output can't be turned on when the set voltage is above your own limit
- A window that is still open when the charger's settings change no longer sends anything
- A change is only confirmed by new values from the charger, exact to 0.01
- "Turn output off" goes before everything else, is repeated when there is no answer, and always stays available
- No changes while the readings are old, missing or invalid
- Controls are turned on per charger, and the voltage limit is asked at the same time
- Changes made outside the app only update a preset when they are still there a moment later
- Clearer messages when a change is not confirmed, better for screen readers

## v1.8
- Faster page changes: a tap fades the page in, a swipe follows your finger and snaps over quickly
- With the output off, it says when a battery is connected and shows the battery voltage

## v1.7
- Tidier screens: compact preset reminder, clearer auto shutdown labels, an About section
- Shows how far the battery is below the set voltage
- Soft edges at the top and bottom

## v1.6
- Swipe between Charge, Presets and Settings
- The output voltage stays visible when the output is off, because a connected battery keeps it live

## v1.5
- New design: tabs, light / dark / AMOLED, Material You or accent colours, short animations

## v1.4
- Change voltage and current without changing the preset; presets can have a name
- Exact names for charger faults
- Reconnects by itself

## v1.0
- First version: live readings, presets, output on and off
