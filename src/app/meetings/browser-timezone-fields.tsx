"use client";

import { useEffect, useRef } from "react";

export function BrowserTimezoneFields() {
  const timezoneInput = useRef<HTMLInputElement>(null);
  const offsetInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const form = timezoneInput.current?.form;
    const localDateTime = form?.querySelector<HTMLInputElement>('input[name="meetingAt"]');
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Colombo";
    if (timezoneInput.current) timezoneInput.current.value = timezone;

    // Use the offset for the selected meeting date, since daylight saving can
    // make today's offset different from the meeting's offset.
    const syncMeetingOffset = () => {
      if (!localDateTime || !offsetInput.current || !localDateTime.value) return;
      offsetInput.current.value = String(new Date(localDateTime.value).getTimezoneOffset());
    };
    localDateTime?.addEventListener("change", syncMeetingOffset);
    form?.addEventListener("submit", syncMeetingOffset);
    syncMeetingOffset();
    return () => {
      localDateTime?.removeEventListener("change", syncMeetingOffset);
      form?.removeEventListener("submit", syncMeetingOffset);
    };
  }, []);

  return <>
    <input ref={timezoneInput} type="hidden" name="timezoneName" defaultValue="Asia/Colombo"/>
    <input ref={offsetInput} type="hidden" name="timezoneOffset" defaultValue="0"/>
  </>;
}
