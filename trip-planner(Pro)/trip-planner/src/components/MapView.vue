<script setup>
import L from 'leaflet'
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
const props = defineProps({ acts: Array })
const emit = defineEmits(['pick'])
const el = ref()
let map, layer, last = ''
const COLORS = ['#0b6e75', '#d9480f', '#6741d9', '#1971c2', '#c2255c', '#2f9e44', '#e67700']
function draw() {
  layer.clearLayers()
  const pts = [], byDay = {}
  for (const a of [...props.acts].sort((p, q) => p.position - q.position))
    if (a.lat != null && a.lng != null) (byDay[a.day] ??= []).push(a)
  for (const [day, list] of Object.entries(byDay)) {
    const c = COLORS[day % COLORS.length]
    L.polyline(list.map(a => [a.lat, a.lng]), { color: c, weight: 3, dashArray: '6 6' }).addTo(layer)
    list.forEach((a, i) => {
      const tip = document.createElement('span')
      tip.textContent = `第${+day + 1}天 ${a.title}`
      L.marker([a.lat, a.lng], { icon: L.divIcon({ className: '', iconSize: [24, 24], html: `<b class="pin" style="background:${c}">${i + 1}</b>` }) })
        .bindTooltip(tip).addTo(layer)
      pts.push([a.lat, a.lng])
    })
  }
  const key = JSON.stringify(pts)
  if (pts.length && key !== last) map.fitBounds(pts, { padding: [30, 30], maxZoom: 14 })
  last = key
}
onMounted(() => {
  map = L.map(el.value).setView([30, 120], 3)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map)
  layer = L.layerGroup().addTo(map)
  map.on('click', e => { const p = e.latlng.wrap(); emit('pick', { lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) }) })
  draw()
})
watch(() => props.acts, draw, { deep: true })
onBeforeUnmount(() => map.remove())
</script>
<template><div ref="el" class="map"></div></template>
