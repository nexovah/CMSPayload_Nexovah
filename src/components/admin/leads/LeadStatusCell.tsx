'use client'

import React, { useState } from 'react'

const OPTIONS: { label: string; value: string }[] = [
  { label: 'New', value: 'new' },
  { label: 'Contacting', value: 'contacting' },
  { label: 'In Progress', value: 'in-progress' },
  { label: 'Follow-Up Later', value: 'follow-up-later' },
  { label: 'Qualified', value: 'qualified' },
  { label: 'Not a Fit', value: 'not-a-fit' },
  { label: 'Converted', value: 'converted' },
]

const STATUS_STYLE: Record<string, { bg: string; color: string }> = {
  new: { bg: '#E7ECE3', color: '#013025' },
  contacting: { bg: '#DCEBFF', color: '#1A4D8F' },
  'in-progress': { bg: '#FFF3CD', color: '#8A6D00' },
  'follow-up-later': { bg: '#FDE8CC', color: '#9A5A00' },
  qualified: { bg: '#D9F7E4', color: '#1A7F4E' },
  'not-a-fit': { bg: '#EDEDED', color: '#555' },
  converted: { bg: '#00D45F', color: '#013025' },
}

// Inline-editable status dropdown for the Leads list table — lets an admin
// flag a lead's status without opening its detail page. Writes straight to
// the REST API (PATCH /api/leads/:id) on change rather than going through
// useField, since list-view cells aren't inside the document's form context.
export function LeadStatusCell({ cellData, rowData }: { cellData?: string; rowData?: { id?: string | number } }) {
  const [value, setValue] = useState(cellData ?? 'new')
  const [saving, setSaving] = useState(false)
  const docId = rowData?.id

  const style = STATUS_STYLE[value] ?? STATUS_STYLE.new

  const onChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value
    const prev = value
    setValue(next)
    setSaving(true)
    try {
      const res = await fetch(`/api/leads/${docId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      })
      if (!res.ok) throw new Error('save failed')
    } catch {
      setValue(prev)
    } finally {
      setSaving(false)
    }
  }

  return (
    <select
      value={value}
      disabled={saving}
      onClick={(e) => e.stopPropagation()}
      onChange={onChange}
      style={{
        background: style.bg,
        color: style.color,
        border: 'none',
        borderRadius: 999,
        padding: '3px 10px',
        fontSize: 12,
        fontWeight: 600,
        cursor: saving ? 'wait' : 'pointer',
        appearance: 'none',
      }}
    >
      {OPTIONS.map((o) => (
        <option key={o.value} value={o.value} style={{ color: '#013025', background: '#fff' }}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export default LeadStatusCell
