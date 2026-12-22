/**
 * @file Read-only modal presenting detailed audit event payload and configuration diffs.
 */

import { Modal } from '@repo/ui/component/Modal';
import React from 'react';
import { ArrowRight, User, Globe, Tag } from 'lucide-react';
import type { PlatformAuditRecord } from '../../types';

export interface AuditDetailsModalProps {
  /** Target audit record, or null when closed. */
  record: PlatformAuditRecord | null;
  /** Modal close callback. */
  onClose: () => void;
}

/**
 * @description Modal dialog inspecting immutable audit metadata, admin identity, and previous/new values.
 * @param {AuditDetailsModalProps} props - Component properties.
 * @returns {React.ReactElement | null} Modal element or null.
 */
export function AuditDetailsModal({
  record,
  onClose,
}: AuditDetailsModalProps): React.ReactElement | null {
  if (!record) return null;

  return (
    <Modal
      open
      onClose={onClose}
      title={record.action}
      description={`${record.id} · ${new Date(record.timestamp).toLocaleString()}`}
      size="lg"
    >
      {/* Overview Metadata Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="p-3.5 rounded-xl border border-rule bg-[#FDFCF7] flex items-center gap-3">
          <User className="w-5 h-5 text-verdigris shrink-0" />
          <div>
            <span className="text-oven-black/60 block font-medium">Administrator:</span>
            <p className="font-bold text-oven-black">{record.adminName}</p>
            <p className="font-mono text-[11px] text-oven-black/70">{record.adminEmail}</p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-rule bg-[#FDFCF7] flex items-center gap-3">
          <Globe className="w-5 h-5 text-verdigris shrink-0" />
          <div>
            <span className="text-oven-black/60 block font-medium">Origin IP Address:</span>
            <p className="font-mono font-bold text-oven-black">
              {record.ipAddress || 'Not recorded'}
            </p>
            <p className="text-[11px] text-oven-black/70">Module: {record.module}</p>
          </div>
        </div>
      </div>

      {/* Description */}
      <div className="p-4 rounded-xl border border-rule bg-[#FDFCF7] text-xs space-y-1">
        <span className="text-oven-black/60 font-bold tracking-wider block">
          Activity Description
        </span>
        <p className="text-oven-black font-medium leading-relaxed">{record.description}</p>
        {record.relatedEntity && (
          <div className="pt-2 mt-2 border-t border-rule/60 flex items-center gap-2">
            <Tag className="w-3.5 h-3.5 text-verdigris" />
            <span className="text-oven-black/60">Target:</span>
            <span className="font-bold text-oven-black">
              {record.relatedEntity.name} ({record.relatedEntity.id})
            </span>
          </div>
        )}
      </div>

      {/* Configuration Changes (Diff) */}
      {record.diff && record.diff.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-bold tracking-wider text-verdigris">
            Configuration Changes (Diff)
          </h4>
          <div className="rounded-xl border border-rule overflow-hidden text-xs">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-flour text-oven-black font-bold border-b border-rule">
                  <th className="py-2.5 px-3">Field</th>
                  <th className="py-2.5 px-3">Previous Value</th>
                  <th className="py-2.5 px-3">New Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule/60">
                {record.diff.map((item, idx) => (
                  <tr key={idx} className="hover:bg-[#FDFCF7]">
                    <td className="py-2.5 px-3 font-mono font-bold text-oven-black">
                      {item.field}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-copper bg-copper/5">
                      {item.previousValue}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#2C571D] bg-[#2C571D]/5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <ArrowRight className="w-3 h-3 text-[#2C571D]" />
                        {item.newValue}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Footer */}
      <div className="flex justify-end pt-3 border-t border-rule">
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2 rounded-lg bg-verdigris text-white text-xs font-bold shadow-xs hover:bg-verdigris/90"
        >
          Close
        </button>
      </div>
    </Modal>
  );
}
