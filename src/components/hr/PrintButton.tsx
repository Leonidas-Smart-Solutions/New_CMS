"use client";

import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

export function PrintButton() {
  return (
    <Button variant="secondary" onClick={() => window.print()}>
      <Icon name="print" /> Print / Save PDF
    </Button>
  );
}
