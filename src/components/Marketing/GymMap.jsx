import { useEffect } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';

function MapCenterUpdater({ lat, lng }) {
  const map = useMap();

  useEffect(() => {
    map.setView([lat, lng], 16, { animate: true });
  }, [lat, lng, map]);

  return null;
}

export default function GymMap({ center, zoom, selectedGym, visibleGyms, onSelectGym }) {
  return (
    <MapContainer center={center} zoom={zoom} scrollWheelZoom={false} className="h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {selectedGym && <MapCenterUpdater lat={selectedGym.lat} lng={selectedGym.lng} />}

      {visibleGyms.map((gym) => {
        const active = gym.id === selectedGym?.id;

        return (
          <CircleMarker
            key={gym.id}
            center={[gym.lat, gym.lng]}
            radius={active ? 10 : 7}
            pathOptions={{
              color: active ? '#b91c1c' : '#334155',
              fillColor: active ? '#ef4444' : '#94a3b8',
              fillOpacity: 0.92,
              weight: 2,
            }}
            eventHandlers={{ click: () => onSelectGym(gym.id) }}
          >
            <Popup>
              <p className="font-semibold">{gym.name}</p>
              <p>{gym.address}</p>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
