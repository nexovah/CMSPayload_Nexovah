'use client'

import React, { useState } from 'react'
import { Button, toast } from '@payloadcms/ui'

// Scans Contacts for likely duplicates (same phone number, closely matching
// name) and merges each group into its oldest record — see
// src/hooks/mergeContacts.ts for the exact matching rule. Never merges on
// name alone, and skips anything ambiguous rather than guessing.
export function MergeDuplicatesButton() {
  const [loading, setLoading] = useState(false)

  const run = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/contacts/merge-duplicates', { method: 'POST', credentials: 'include' })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error || 'Merge failed')
      const { mergedGroups, deletedContactIds, skippedAmbiguous } = data
      toast.success(
        `Merged ${mergedGroups} duplicate group(s), removed ${deletedContactIds.length} duplicate contact(s).` +
          (skippedAmbiguous.length ? ` Skipped ${skippedAmbiguous.length} ambiguous match(es) — check manually.` : ''),
      )
      window.location.reload()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Merge failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ marginBottom: 16 }}>
      <Button buttonStyle="secondary" size="small" onClick={run} disabled={loading}>
        {loading ? 'Merging…' : 'Merge Duplicate Contacts'}
      </Button>
    </div>
  )
}

export default MergeDuplicatesButton
