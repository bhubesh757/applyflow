export const EXT_ATTR = 'data-applyflow-ext';
export const EXT_ACK_ATTR = 'data-applyflow-ext-ack';
export const OPEN_FOR_JOB_EVENT = 'applyflow:open-for-job';
export const RETURN_TO_JOB_EVENT = 'applyflow:return-to-job';

export function getExtensionBridgeVersion(): string | null {
  if (typeof document === 'undefined') return null;
  return document.documentElement.getAttribute(EXT_ATTR) || null;
}

export function isExtensionBridgePresent(): boolean {
  return getExtensionBridgeVersion() !== null;
}

export function dispatchOpenForJob(payload: {
  jobId: string;
  applyUrl: string;
  jobTitle?: string;
  company?: string;
  resumeId?: string | null;
}): boolean {
  if (typeof document === 'undefined' || !isExtensionBridgePresent()) return false;
  const expectsAck = document.documentElement.hasAttribute(EXT_ACK_ATTR);
  const event = new CustomEvent(OPEN_FOR_JOB_EVENT, {
    detail: JSON.stringify(payload),
    cancelable: true
  });
  const notCancelled = document.dispatchEvent(event);
  return expectsAck ? !notCancelled : true;
}
