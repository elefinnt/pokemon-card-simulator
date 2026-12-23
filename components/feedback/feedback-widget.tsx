'use client'

import { OutsidePack } from '@/components/outside-pack'
import { FeedbackDialogHost } from './feedback-dialog'
import { FeedbackFab } from './feedback-fab'
import { FeedbackNudge } from './feedback-nudge'

/** Global feedback chrome: corner button, occasional nudge, and the dialog. */
export function FeedbackWidget() {
  return (
    <>
      <OutsidePack>
        <FeedbackFab />
        <FeedbackNudge />
      </OutsidePack>
      <FeedbackDialogHost />
    </>
  )
}
