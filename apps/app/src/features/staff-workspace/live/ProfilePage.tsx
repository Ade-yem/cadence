/** @file The signed-in person's account and the workspace they are in. */
import React from 'react';
import type { StaffSession } from '@repo/ui/auth/auth';
import { Button, Facts, PageHeader, Panel } from '@repo/ui/kit';

export function ProfilePage({
  session,
  department,
  onChangeWorkspace,
}: {
  session: StaffSession;
  department: string;
  onChangeWorkspace: () => void;
}): React.ReactElement {
  return (
    <>
      <PageHeader
        title="Your profile"
        actions={<Button onClick={onChangeWorkspace}>Change workspace</Button>}
      />
      <Panel title="Account" padded>
        <Facts
          items={[
            { label: 'Name', value: session.displayName },
            { label: 'Email', value: session.email },
            { label: 'Role', value: session.role },
            { label: 'Branch', value: session.branchName },
            { label: 'Department', value: department },
          ]}
        />
        <p className="cd-hint">Your manager or the owner can change these.</p>
      </Panel>
    </>
  );
}
