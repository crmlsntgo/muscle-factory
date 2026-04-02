# Gym Locations Setup Guide

This project renders gym branches from one source file:

- src/utils/gymLocations.js

The landing page Locations section reads this array and automatically:

- shows each gym in the searchable branch list
- places a marker on the interactive map
- centers the map when a branch is selected

## Add A New Gym

1. Open src/utils/gymLocations.js.
2. Add a new object to the gymLocations array.
3. Use this format:

```js
{
  id: 'unique-id-here',
  name: 'GoGym Branch Name',
  address: 'Full street address, city',
  lat: 14.0000,
  lng: 121.0000,
}
```

## Field Rules

- id: unique, lowercase, hyphenated string
- name: branch display name
- address: full readable address
- lat: latitude number (decimal)
- lng: longitude number (decimal)

## Where To Get Coordinates

1. Open Google Maps.
2. Right-click the exact branch entrance.
3. Copy the latitude/longitude pair.
4. Paste them into lat and lng.

## Verify It Works

1. Run npm run dev.
2. Open the landing page.
3. Go to the Locations section.
4. Search/select your new branch.
5. Confirm the map marker appears and centers correctly.

## Current Seed Data

The app currently includes 7 gym locations by default.
