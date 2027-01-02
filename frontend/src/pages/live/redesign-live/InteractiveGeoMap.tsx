import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { GeoNode } from "../../../geography/geoModel";

export type MappedCityPoint = {
  location: GeoNode & { latitude: number; longitude: number };
  countryNames: string[];
  facilityCount: number;
  facilityNames: string[];
  companyNames: string[];
  eventCount: number;
};

type Props = {
  points: MappedCityPoint[];
  selectedCityName?: string;
  onSelectCity: (cityName: string) => void;
};

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function InteractiveGeoMap({ points, selectedCityName, onSelectCity }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectCity);

  useEffect(() => {
    onSelectRef.current = onSelectCity;
  }, [onSelectCity]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [28, 12],
      zoom: 2,
      minZoom: 2,
      maxZoom: 12,
      worldCopyJump: true,
      scrollWheelZoom: true,
    });

    // Clean light Esri World Gray Canvas basemap + reference labels matching #F8FAFC (no API key required)
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      {
        attribution:
          'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
        maxZoom: 16,
      },
    ).addTo(map);
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 16,
        pane: "overlayPane",
      },
    ).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Sync markers and bounds whenever points or selection changes
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const bounds: L.LatLngExpression[] = [];

    for (const pt of points) {
      const { latitude, longitude, name, city, region, coordinate_source } = pt.location;
      const latLng: L.LatLngExpression = [latitude, longitude];
      bounds.push(latLng);

      const cityLabel = (city?.trim() || name.trim());
      const isSelected = Boolean(
        selectedCityName &&
          cityLabel.toLowerCase() === selectedCityName.trim().toLowerCase(),
      );
      const hasEvent = pt.eventCount > 0;
      const radius = isSelected ? 10 : pt.facilityCount > 1 ? 8 : 7;

      // Distinct neutral/informational styling (never risk shading!)
      const marker = L.circleMarker(latLng, {
        radius,
        color: isSelected ? "#0f172a" : hasEvent ? "#854d0e" : "#1d4ed8",
        weight: isSelected ? 3 : 2,
        fillColor: hasEvent ? "#fef08a" : "#93c5fd",
        fillOpacity: 0.9,
      });

      const subParts = [region, ...pt.countryNames].filter(Boolean);
      const popupLines = [
        `<div class="ra3-map-popup">`,
        `<strong>${escapeHtml(cityLabel)}</strong>`,
        subParts.length ? `<div class="ra3-map-popup-sub">${escapeHtml(subParts.join(", "))}</div>` : "",
        `<div class="ra3-map-popup-row">Facilities: <b>${pt.facilityCount}</b> · Events (OCCURS_AT): <b>${pt.eventCount}</b></div>`,
        pt.companyNames.length
          ? `<div class="ra3-map-popup-row">Companies: ${escapeHtml(pt.companyNames.slice(0, 4).join(", "))}${pt.companyNames.length > 4 ? "…" : ""}</div>`
          : "",
        coordinate_source
          ? `<div class="ra3-map-popup-sub">Source: ${escapeHtml(coordinate_source)}</div>`
          : "",
        `</div>`,
      ].join("");

      marker.bindTooltip(`${cityLabel} (${pt.facilityCount} fac.)`, {
        direction: "top",
        offset: [0, -8],
      });
      marker.bindPopup(popupLines);
      marker.on("click", () => onSelectRef.current(cityLabel));
      marker.addTo(layer);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], 6, { animate: false });
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 6, animate: false });
    }
  }, [points, selectedCityName]);

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map || points.length === 0) return;
    if (points.length === 1) {
      map.setView([points[0].location.latitude, points[0].location.longitude], 6);
      return;
    }
    const bounds = L.latLngBounds(
      points.map((pt) => [pt.location.latitude, pt.location.longitude] as L.LatLngExpression),
    );
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 6 });
  };

  return (
    <div className="ra3-map-shell" data-testid="geo-leaflet-map">
      <div className="ra3-map-toolbar">
        <div className="ra3-map-legend" aria-label="Map legend">
          <span className="ra3-map-legend-item">
            <span className="ra3-map-dot" data-kind="facility" aria-hidden="true" />
            City with recorded facility
          </span>
          <span className="ra3-map-legend-item">
            <span className="ra3-map-dot" data-kind="event" aria-hidden="true" />
            Includes event OCCURS_AT
          </span>
        </div>
        <button type="button" className="ra3-btn ra3-btn-sm" onClick={handleFitAll}>
          Fit all ({points.length})
        </button>
      </div>
      <div
        ref={containerRef}
        className="ra3-map-canvas"
        role="region"
        aria-label="Interactive city-level geography map"
      />
      <p className="ra3-map-caption">
        City-level context only · approximate source-backed coordinates · no geographic risk
        aggregation. Click any marker to filter the table.
      </p>
    </div>
  );
}
