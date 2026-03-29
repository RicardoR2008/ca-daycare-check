import { useState, useCallback, useEffect, useRef } from "react";

/*
  CA DayCareCheck — California Childcare Inspection Data

  Data sources:
  1. CKAN Data API (proxied via /api/ckan/ to avoid CORS)
     Actual: data.chhs.ca.gov/api/3/action/datastore_search
     Resource: 7aed8063-cea7-4367-8651-c81643164ae0 (Child Care Centers)
  2. CCLD Transparency API — inspection reports (external links)
  3. CCLD Facility Detail pages (external links)
*/

const CKAN_PROXY = "/api/ckan";
const RESOURCE_ID = "7aed8063-cea7-4367-8651-c81643164ae0";
const CCLD_DETAIL = "https://www.ccld.dss.ca.gov/carefacilitysearch/FacDetail";
const CCLD_REPORT = "https://www.ccld.dss.ca.gov/transparencyapi/api/FacilityReports";
const REQUEST_TIMEOUT_MS = 15000;

// ── Helpers ──

function formatDate(d) {
  if (!d) return "—";
  try {
    const date = new Date(d);
    if (isNaN(date.getTime())) return d;
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  } catch { return d; }
}

// Normalize field access — CKAN may return varying-case field names
function get(f, ...keys) {
  for (const k of keys) {
    if (f[k] !== undefined && f[k] !== null && f[k] !== "") return f[k];
  }
  return null;
}

function getFacilityNumber(f) {
  return get(f, "facility_number", "FACILITY_NUMBER", "Facility Number") || "";
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ── API with timeout ──

async function fetchWithTimeout(url, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    if (err.name === "AbortError") {
      throw new Error("Request timed out. The California data server may be slow — please try again.");
    }
    throw err;
  }
}

async function searchFacilities(query, limit = 100) {
  const url = `${CKAN_PROXY}/datastore_search?resource_id=${RESOURCE_ID}&q=${encodeURIComponent(query)}&limit=${limit}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`California data API returned status ${res.status}. Please try again.`);
  const data = await res.json();
  if (!data.success) throw new Error("California data API returned an error. Please try again.");
  return data.result?.records || [];
}

async function searchByField(field, value, limit = 100) {
  const filters = JSON.stringify({ [field]: value });
  const url = `${CKAN_PROXY}/datastore_search?resource_id=${RESOURCE_ID}&filters=${encodeURIComponent(filters)}&limit=${limit}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`California data API returned status ${res.status}. Please try again.`);
  const data = await res.json();
  if (!data.success) throw new Error("California data API returned an error. Please try again.");
  return data.result?.records || [];
}

// ── Small UI pieces ──

function Pill({ label, color, bg }) {
  return (
    <span style={{ fontSize: 10, fontWeight: 700, color, background: bg, padding: "2px 8px", borderRadius: 4, letterSpacing: "0.04em", textTransform: "uppercase", whiteSpace: "nowrap", display: "inline-block" }}>
      {label}
    </span>
  );
}

function StatBox({ label, value, sub }) {
  return (
    <div style={{ background: "#F8F8F7", borderRadius: 10, padding: "12px 14px", border: "1px solid #E8E6E1", minWidth: 0 }}>
      <div style={{ fontSize: 10, color: "#8C877D", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 600, marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 16, color: "#1A1814", fontWeight: 700, fontFamily: "'Instrument Serif', Georgia, serif", overflow: "hidden", textOverflow: "ellipsis" }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: "#8C877D", marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function ExternalLink({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "12px 16px", borderRadius: 10, border: "1px solid #E8E6E1",
      background: "#fff", textDecoration: "none", color: "#1A1814",
      fontSize: 13, fontWeight: 500, fontFamily: "'DM Sans', sans-serif",
      transition: "border-color 0.15s",
    }}
      onMouseEnter={e => e.currentTarget.style.borderColor = "#1A1814"}
      onMouseLeave={e => e.currentTarget.style.borderColor = "#E8E6E1"}
    >
      <span>{children}</span>
      <span style={{ color: "#8C877D", flexShrink: 0, marginLeft: 8 }}>↗</span>
    </a>
  );
}

function LoadingSkeleton() {
  return (
    <div style={{ animation: "fadeUp 0.2s ease" }}>
      {[1, 2, 3, 4].map(i => (
        <div key={i} style={{
          padding: 16, border: "1px solid #E8E6E1", borderRadius: 12, marginBottom: 10,
          background: "#fff",
        }}>
          <div style={{ height: 16, width: "60%", background: "#F0EFEB", borderRadius: 4, marginBottom: 8, animation: "pulse 1.5s ease infinite" }} />
          <div style={{ height: 12, width: "40%", background: "#F0EFEB", borderRadius: 4, marginBottom: 12 }} />
          <div style={{ display: "flex", gap: 6 }}>
            <div style={{ height: 18, width: 70, background: "#F0EFEB", borderRadius: 4 }} />
            <div style={{ height: 18, width: 60, background: "#F0EFEB", borderRadius: 4 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Facility Detail ──

function FacilityDetail({ facility, onBack }) {
  useEffect(() => { scrollToTop(); }, []);

  const facNum = getFacilityNumber(facility);
  const name = get(facility, "facility_name", "FACILITY_NAME") || "Unknown Facility";
  const address = get(facility, "facility_address", "FACILITY_ADDRESS") || "";
  const city = get(facility, "facility_city", "FACILITY_CITY") || "";
  const state = get(facility, "facility_state", "FACILITY_STATE") || "CA";
  const zip = get(facility, "facility_zip", "FACILITY_ZIP") || "";
  const phone = get(facility, "facility_telephone_number", "FACILITY_TELEPHONE_NUMBER") || "";
  const status = get(facility, "facility_status", "FACILITY_STATUS") || "";
  const capacity = get(facility, "facility_capacity", "FACILITY_CAPACITY") || "";
  const licenseDate = get(facility, "license_first_date", "LICENSE_FIRST_DATE") || "";
  const closedDate = get(facility, "closed_date", "CLOSED_DATE") || "";
  const county = get(facility, "county_name", "COUNTY_NAME") || "";
  const licensee = get(facility, "licensee", "LICENSEE") || "";
  const administrator = get(facility, "facility_administrator", "FACILITY_ADMINISTRATOR") || "";
  const facilityType = get(facility, "facility_type", "FACILITY_TYPE") || "";
  const fileDate = get(facility, "file_date", "FILE_DATE") || "";

  const detailUrl = facNum ? `${CCLD_DETAIL}/${facNum}` : null;
  const isClosed = status && status.toUpperCase() !== "LICENSED";

  return (
    <div style={{ animation: "slideIn 0.3s ease" }}>
      <button onClick={onBack} aria-label="Back to results" style={{ background: "none", border: "none", color: "#8C877D", cursor: "pointer", fontSize: 13, padding: "8px 0", marginBottom: 16, fontFamily: "'DM Sans', sans-serif", display: "flex", alignItems: "center", gap: 4 }}>
        ← Back to results
      </button>

      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ margin: 0, fontSize: 24, color: "#1A1814", fontFamily: "'Instrument Serif', Georgia, serif", fontWeight: 400, lineHeight: 1.3 }}>{name}</h2>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: "#8C877D" }}>{address}{city ? `, ${city}` : ""}{state ? `, ${state}` : ""}{zip ? ` ${zip}` : ""}</p>
        {phone && <p style={{ margin: "2px 0 0", fontSize: 13, color: "#8C877D" }}>{phone}</p>}
        <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
          {status && (
            <Pill
              label={status}
              color={isClosed ? "#92400E" : "#166534"}
              bg={isClosed ? "#FEF3C7" : "#DCFCE7"}
            />
          )}
          {county && <Pill label={county + " County"} color="#4338CA" bg="#EEF2FF" />}
          {facilityType && <Pill label={facilityType} color="#0E7490" bg="#ECFEFF" />}
        </div>
      </div>

      {/* Stats grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10, marginBottom: 24 }}>
        {capacity && <StatBox label="Capacity" value={capacity + " children"} />}
        {!capacity && <StatBox label="Capacity" value="—" />}
        <StatBox label="Licensed Since" value={formatDate(licenseDate)} />
        {isClosed && closedDate && <StatBox label="Closed Date" value={formatDate(closedDate)} />}
        <StatBox label="Facility Number" value={facNum || "—"} />
      </div>

      {/* Administrator & Licensee */}
      {(administrator || licensee) && (
        <div style={{ marginBottom: 24 }}>
          <h3 style={{ margin: "0 0 10px", fontSize: 16, color: "#1A1814", fontFamily: "'Instrument Serif', Georgia, serif", fontWeight: 400 }}>
            Operator Information
          </h3>
          <div style={{ padding: 14, background: "#F8F8F7", borderRadius: 10, border: "1px solid #E8E6E1", fontSize: 13, color: "#44403C", lineHeight: 1.8 }}>
            {licensee && <div><span style={{ color: "#8C877D", fontSize: 12 }}>Licensee:</span> {licensee}</div>}
            {administrator && <div><span style={{ color: "#8C877D", fontSize: 12 }}>Administrator:</span> {administrator}</div>}
          </div>
        </div>
      )}

      {/* Inspection reports CTA */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 24 }}>
        <h3 style={{ margin: "0 0 4px", fontSize: 16, color: "#1A1814", fontFamily: "'Instrument Serif', Georgia, serif", fontWeight: 400 }}>
          Inspection & Violation Records
        </h3>
        <p style={{ margin: "0 0 8px", fontSize: 12, color: "#8C877D", lineHeight: 1.5 }}>
          View citations, complaints, visit history, and inspection reports on the official state website.
        </p>
        {detailUrl && <ExternalLink href={detailUrl}>View Full Facility Record on CCLD</ExternalLink>}
        {facNum && <ExternalLink href={`${CCLD_REPORT}?facNum=${facNum}&inx=0`}>View Most Recent Inspection Report</ExternalLink>}
      </div>

      {/* Data freshness note */}
      <div style={{ padding: 14, background: "#FFFBEB", borderRadius: 10, border: "1px solid #FDE68A", fontSize: 12, color: "#92400E", lineHeight: 1.6 }}>
        <strong>Note:</strong> This listing shows basic facility information from the California CDSS open data portal{fileDate ? ` (data file: ${fileDate})` : ""}. For detailed inspection history, violations, citations, and complaint records, click "View Full Facility Record" above to visit the official CCLD Transparency site.
      </div>
    </div>
  );
}

// ── Facility Card (keyboard accessible) ──

function FacilityCard({ facility, onClick }) {
  const name = get(facility, "facility_name", "FACILITY_NAME") || "Unknown";
  const address = get(facility, "facility_address", "FACILITY_ADDRESS") || "";
  const city = get(facility, "facility_city", "FACILITY_CITY") || "";
  const status = get(facility, "facility_status", "FACILITY_STATUS") || "";
  const capacity = get(facility, "facility_capacity", "FACILITY_CAPACITY") || "";
  const licenseDate = get(facility, "license_first_date", "LICENSE_FIRST_DATE") || "";
  const closedDate = get(facility, "closed_date", "CLOSED_DATE") || "";
  const county = get(facility, "county_name", "COUNTY_NAME") || "";
  const isClosed = status && status.toUpperCase() !== "LICENSED";

  return (
    <div
      onClick={onClick}
      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } }}
      tabIndex={0}
      role="button"
      aria-label={`View details for ${name}`}
      style={{
        padding: 16, border: `1px solid ${isClosed ? "#FDE68A" : "#E8E6E1"}`,
        borderRadius: 12, marginBottom: 10, cursor: "pointer",
        background: isClosed ? "#FFFDF5" : "#fff",
        transition: "all 0.15s ease",
        outline: "none",
      }}
      onFocus={e => { e.currentTarget.style.borderColor = "#1A1814"; e.currentTarget.style.boxShadow = "0 0 0 2px rgba(26,24,20,0.15)"; }}
      onBlur={e => { e.currentTarget.style.borderColor = isClosed ? "#FDE68A" : "#E8E6E1"; e.currentTarget.style.boxShadow = "none"; }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = "#1A1814"; e.currentTarget.style.boxShadow = "0 2px 12px rgba(0,0,0,0.06)"; }}
      onMouseLeave={e => { if (document.activeElement !== e.currentTarget) { e.currentTarget.style.borderColor = isClosed ? "#FDE68A" : "#E8E6E1"; e.currentTarget.style.boxShadow = "none"; }}}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 400, fontFamily: "'Instrument Serif', Georgia, serif", color: "#1A1814", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</h3>
          <p style={{ margin: "3px 0 0", fontSize: 12, color: "#8C877D", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{address}{city ? `, ${city}` : ""}</p>
        </div>
        <span style={{ color: "#B8B3AA", fontSize: 18, marginLeft: 8, lineHeight: 1, flexShrink: 0 }} aria-hidden="true">›</span>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
        {status.toUpperCase() === "LICENSED" && <Pill label="Licensed" color="#166534" bg="#DCFCE7" />}
        {isClosed && <Pill label={status || "Closed"} color="#92400E" bg="#FEF3C7" />}
        {capacity && <span style={{ fontSize: 11, color: "#8C877D" }}>Cap: {capacity}</span>}
        {county && <span style={{ fontSize: 11, color: "#8C877D" }}>{county} Co.</span>}
        {licenseDate && !isClosed && <span style={{ fontSize: 11, color: "#B8B3AA", marginLeft: "auto", whiteSpace: "nowrap" }}>Licensed {formatDate(licenseDate)}</span>}
        {isClosed && closedDate && <span style={{ fontSize: 11, color: "#B8B3AA", marginLeft: "auto", whiteSpace: "nowrap" }}>Closed {formatDate(closedDate)}</span>}
      </div>
    </div>
  );
}

// ── Search Screen ──

function SearchScreen({ onSelect }) {
  const [query, setQuery] = useState("");
  const [searchType, setSearchType] = useState("city");
  const [facilities, setFacilities] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [searched, setSearched] = useState(false);
  const [sortBy, setSortBy] = useState("name");
  const abortRef = useRef(0);

  const runSearch = useCallback(async (q, type) => {
    if (!q.trim()) return;
    const requestId = ++abortRef.current;
    setLoading(true);
    setError(null);
    setSearched(true);
    setFacilities([]);
    try {
      let results;
      if (type === "city") {
        results = await searchByField("facility_city", q.trim().toUpperCase(), 100);
        if (abortRef.current !== requestId) return;
        if (!results || results.length === 0) results = await searchFacilities(q.trim(), 100);
      } else if (type === "zip") {
        results = await searchByField("facility_zip", q.trim(), 100);
        if (abortRef.current !== requestId) return;
        if (!results || results.length === 0) results = await searchFacilities(q.trim(), 100);
      } else {
        results = await searchFacilities(q.trim(), 100);
      }
      if (abortRef.current !== requestId) return;
      setFacilities(results || []);
    } catch (err) {
      if (abortRef.current !== requestId) return;
      console.error("Search failed:", err);
      setError(err.message || "Failed to fetch data. Please check your connection and try again.");
    } finally {
      if (abortRef.current === requestId) setLoading(false);
    }
  }, []);

  const doSearch = useCallback(() => {
    runSearch(query, searchType);
  }, [query, searchType, runSearch]);

  const quickSearch = useCallback((city) => {
    setQuery(city);
    setSearchType("city");
    runSearch(city, "city");
  }, [runSearch]);

  const sorted = [...facilities].sort((a, b) => {
    if (sortBy === "name") {
      const na = (get(a, "facility_name", "FACILITY_NAME") || "").toString();
      const nb = (get(b, "facility_name", "FACILITY_NAME") || "").toString();
      return na.localeCompare(nb);
    }
    if (sortBy === "capacity") {
      const ca = parseInt(get(a, "facility_capacity", "FACILITY_CAPACITY") || "0", 10);
      const cb = parseInt(get(b, "facility_capacity", "FACILITY_CAPACITY") || "0", 10);
      return cb - ca;
    }
    if (sortBy === "status") {
      const sa = (get(a, "facility_status", "FACILITY_STATUS") || "").toUpperCase() === "LICENSED" ? 0 : 1;
      const sb = (get(b, "facility_status", "FACILITY_STATUS") || "").toUpperCase() === "LICENSED" ? 0 : 1;
      if (sa !== sb) return sa - sb;
      const na = (get(a, "facility_name", "FACILITY_NAME") || "").toString();
      const nb = (get(b, "facility_name", "FACILITY_NAME") || "").toString();
      return na.localeCompare(nb);
    }
    return 0;
  });

  const licensedCount = facilities.filter(f => (get(f, "facility_status", "FACILITY_STATUS") || "").toUpperCase() === "LICENSED").length;
  const totalCapacity = facilities.reduce((s, f) => s + (parseInt(get(f, "facility_capacity", "FACILITY_CAPACITY") || "0", 10) || 0), 0);

  return (
    <div style={{ animation: "fadeUp 0.25s ease" }}>
      {/* Search type tabs */}
      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        {[
          { key: "city", label: "City" },
          { key: "zip", label: "ZIP Code" },
          { key: "name", label: "Facility Name" },
        ].map(t => (
          <button key={t.key} onClick={() => setSearchType(t.key)} aria-pressed={searchType === t.key} style={{
            padding: "6px 14px", borderRadius: 6,
            border: `1px solid ${searchType === t.key ? "#1A1814" : "#D6D3CD"}`,
            background: searchType === t.key ? "#1A1814" : "#fff",
            color: searchType === t.key ? "#fff" : "#44403C",
            fontSize: 12, fontWeight: 500, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
          }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Search input */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <input
          type="text" value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => e.key === "Enter" && doSearch()}
          aria-label="Search California child care centers"
          maxLength={100}
          placeholder={
            searchType === "city" ? "e.g. Sacramento, Los Angeles, Oakland…" :
            searchType === "zip" ? "e.g. 90210, 94103…" :
            "e.g. Bright Horizons, KinderCare…"
          }
          style={{
            flex: 1, padding: "12px 16px", border: "1px solid #D6D3CD", borderRadius: 10,
            fontSize: 14, outline: "none", fontFamily: "'DM Sans', sans-serif", background: "#FAFAF8",
            minWidth: 0,
          }}
        />
        <button onClick={doSearch} disabled={loading || !query.trim()} style={{
          padding: "12px 20px", borderRadius: 10, border: "none",
          background: loading ? "#8C877D" : "#1A1814", color: "#fff",
          fontSize: 14, fontWeight: 600, cursor: loading ? "wait" : "pointer",
          fontFamily: "'DM Sans', sans-serif", whiteSpace: "nowrap",
          opacity: (!query.trim() && !loading) ? 0.5 : 1,
          flexShrink: 0,
        }}>
          {loading ? "Searching…" : "Search"}
        </button>
      </div>

      {/* Error state */}
      {error && (
        <div style={{ padding: 16, background: "#FEF2F2", borderRadius: 10, border: "1px solid #FECACA", marginBottom: 16 }}>
          <p style={{ margin: 0, fontSize: 13, color: "#991B1B", fontWeight: 600 }}>Could not reach the California CDSS Data API</p>
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "#B91C1C", lineHeight: 1.5 }}>
            {error}
          </p>
          <a href="https://www.ccld.dss.ca.gov/carefacilitysearch/" target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: 8, fontSize: 13, color: "#1D4ED8", fontWeight: 500 }}>
            Search directly on the CCLD website ↗
          </a>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && <LoadingSkeleton />}

      {/* Results */}
      {!loading && !error && facilities.length > 0 && (
        <>
          {/* Summary bar */}
          <div style={{ display: "flex", gap: 8, marginBottom: 14, padding: "12px 14px", background: "#F8F8F7", borderRadius: 10, border: "1px solid #E8E6E1", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 60px", minWidth: 60 }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: "#1A1814", fontFamily: "'Instrument Serif', Georgia, serif" }}>{facilities.length}</div>
              <div style={{ fontSize: 11, color: "#8C877D" }}>Centers</div>
            </div>
            <div style={{ flex: "1 1 60px", minWidth: 60 }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: "#166534", fontFamily: "'Instrument Serif', Georgia, serif" }}>{licensedCount}</div>
              <div style={{ fontSize: 11, color: "#8C877D" }}>Licensed</div>
            </div>
            <div style={{ flex: "1 1 60px", minWidth: 60 }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: "#4338CA", fontFamily: "'Instrument Serif', Georgia, serif" }}>{totalCapacity.toLocaleString()}</div>
              <div style={{ fontSize: 11, color: "#8C877D" }}>Total Capacity</div>
            </div>
          </div>

          {/* Sort buttons */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
            <span style={{ fontSize: 11, color: "#8C877D", fontWeight: 500 }}>Sort:</span>
            {[
              { key: "name", label: "Name A–Z" },
              { key: "capacity", label: "Largest" },
              { key: "status", label: "Status" },
            ].map(s => (
              <button key={s.key} onClick={() => setSortBy(s.key)} aria-pressed={sortBy === s.key} style={{
                padding: "4px 10px", borderRadius: 5,
                border: `1px solid ${sortBy === s.key ? "#1A1814" : "#D6D3CD"}`,
                background: sortBy === s.key ? "#1A1814" : "transparent",
                color: sortBy === s.key ? "#fff" : "#8C877D",
                fontSize: 11, fontWeight: 500, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
              }}>
                {s.label}
              </button>
            ))}
          </div>

          {/* Facility list */}
          {sorted.map((f, i) => (
            <FacilityCard key={getFacilityNumber(f) || `row-${i}`} facility={f} onClick={() => onSelect(f)} />
          ))}

          {facilities.length >= 100 && (
            <p style={{ textAlign: "center", fontSize: 12, color: "#8C877D", marginTop: 12 }}>
              Showing first 100 results. Try a more specific search to narrow down.
            </p>
          )}
        </>
      )}

      {/* Empty state */}
      {searched && !loading && !error && facilities.length === 0 && (
        <div style={{ textAlign: "center", padding: "40px 20px", background: "#F8F8F7", borderRadius: 12, border: "1px solid #E8E6E1" }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}>🔍</div>
          <div style={{ fontWeight: 600, fontSize: 15, color: "#44403C" }}>No centers found</div>
          <div style={{ fontSize: 13, color: "#8C877D", marginTop: 4 }}>
            {searchType === "city"
              ? "Try the full city name (e.g. LOS ANGELES, SACRAMENTO)."
              : searchType === "zip"
              ? "Try a different California ZIP code."
              : "Try a different spelling or search by city instead."}
          </div>
        </div>
      )}

      {/* Initial state */}
      {!searched && (
        <div style={{ textAlign: "center", padding: "48px 20px" }}>
          <div style={{ fontSize: 40, marginBottom: 14, opacity: 0.5 }}>🏫</div>
          <p style={{ fontSize: 15, color: "#44403C", fontWeight: 500, margin: "0 0 8px" }}>Search California Child Care Centers</p>
          <p style={{ fontSize: 13, color: "#8C877D", lineHeight: 1.6, maxWidth: 380, margin: "0 auto" }}>
            Enter a city, ZIP code, or facility name to find licensed child care centers. View facility details and access official inspection records, citations, and complaint history from the California CDSS.
          </p>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 20 }}>
            {["Sacramento", "Oakland", "San Diego", "Fresno"].map(c => (
              <button key={c} onClick={() => quickSearch(c)} style={{
                padding: "8px 16px", borderRadius: 20, border: "1px solid #D6D3CD",
                background: "#fff", fontSize: 12, color: "#44403C", cursor: "pointer",
                fontFamily: "'DM Sans', sans-serif", transition: "border-color 0.15s",
              }}
                onMouseEnter={e => e.currentTarget.style.borderColor = "#1A1814"}
                onMouseLeave={e => e.currentTarget.style.borderColor = "#D6D3CD"}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main App ──

export default function App() {
  const [selected, setSelected] = useState(null);

  // Browser history management
  useEffect(() => {
    const onPopState = (e) => {
      if (e.state?.view === "detail") {
        // User pressed forward to a detail — we don't have the facility object in history,
        // so just go back to search
        setSelected(null);
      } else {
        setSelected(null);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const selectFacility = useCallback((f) => {
    setSelected(f);
    scrollToTop();
    window.history.pushState({ view: "detail" }, "");
  }, []);

  const goBack = useCallback(() => {
    setSelected(null);
    window.history.back();
  }, []);

  return (
    <>
      <style>{`
        @keyframes slideIn { from { opacity:0; transform:translateX(12px); } to { opacity:1; transform:translateX(0); } }
        @keyframes fadeUp { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
        * { box-sizing: border-box; }
        input:focus { border-color: #1A1814 !important; box-shadow: 0 0 0 2px rgba(26,24,20,0.1); }
      `}</style>
      <div style={{ fontFamily: "'DM Sans', sans-serif", maxWidth: 640, margin: "0 auto", padding: "0 16px 40px", color: "#1A1814", minHeight: "100vh" }}>

        {/* Header */}
        <header style={{ padding: "24px 0 20px", borderBottom: "1px solid #E8E6E1", marginBottom: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 28, fontFamily: "'Instrument Serif', Georgia, serif", fontWeight: 400, letterSpacing: "-0.01em" }}>
                CA DayCare<span style={{ color: "#B91C1C" }}>Check</span>
              </h1>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "#8C877D", letterSpacing: "0.02em" }}>
                California CDSS inspection data · live from data.chhs.ca.gov
              </p>
            </div>
            {selected && (
              <button onClick={goBack} style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #D6D3CD", background: "#fff", fontSize: 12, cursor: "pointer", fontFamily: "'DM Sans', sans-serif", color: "#8C877D", fontWeight: 500 }}>
                ← New Search
              </button>
            )}
          </div>
        </header>

        <main>
          {selected ? (
            <FacilityDetail facility={selected} onBack={goBack} />
          ) : (
            <SearchScreen onSelect={selectFacility} />
          )}
        </main>

        {/* Disclaimer */}
        <div style={{ marginTop: 28, padding: 14, background: "#F8F8F7", borderRadius: 10, border: "1px solid #E8E6E1", fontSize: 11, color: "#8C877D", lineHeight: 1.6 }}>
          <strong style={{ color: "#44403C" }}>Disclaimer:</strong> This site displays publicly available data from the California Department of Social Services, Community Care Licensing Division. Data may not reflect the most recent inspections or changes in facility status. This tool is for informational purposes only and does not constitute legal, safety, or childcare advice. Always verify information directly with the facility and the{" "}
          <a href="https://www.ccld.dss.ca.gov/carefacilitysearch/" target="_blank" rel="noopener noreferrer" style={{ color: "#1D4ED8" }}>official CCLD website</a> before making childcare decisions.
        </div>

        {/* Footer */}
        <footer style={{ marginTop: 12, padding: 14, background: "#F8F8F7", borderRadius: 10, border: "1px solid #E8E6E1", fontSize: 11, color: "#8C877D", lineHeight: 1.6, textAlign: "center" }}>
          Data from the{" "}
          <a href="https://data.chhs.ca.gov/dataset/ccl-facilities" target="_blank" rel="noopener noreferrer" style={{ color: "#1D4ED8" }}>CalHHS Open Data Portal</a>.
          {" "}Full inspection reports at the{" "}
          <a href="https://www.ccld.dss.ca.gov/carefacilitysearch/" target="_blank" rel="noopener noreferrer" style={{ color: "#1D4ED8" }}>CCLD Transparency Website</a>.
        </footer>
      </div>
    </>
  );
}
