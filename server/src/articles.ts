import type { Source } from "@stream-desk/contracts";

export const articles: Source[] = [
  {
    id: "billing-cycle",
    title: "When you are billed",
    body: "Fernway bills each workspace on the day the paid plan started. Monthly plans renew every month and annual plans renew every twelve months. A failed card payment is retried after 1, 3 and 5 days before the workspace is paused.",
  },
  {
    id: "refunds",
    title: "Refunds",
    body: "Annual plans can be refunded in full within 30 days of purchase. Monthly plans are not refunded, but cancelling stops the next charge. Refunds return to the original payment method within 5 to 10 business days.",
  },
  {
    id: "plan-changes",
    title: "Changing your plan",
    body: "Workspace owners can upgrade or downgrade under Settings, then Plan. Upgrades apply immediately and are prorated. Downgrades take effect at the end of the current billing period.",
  },
  {
    id: "cancel",
    title: "Cancelling a subscription",
    body: "Owners cancel under Settings, then Plan, then Cancel subscription. The workspace stays active until the paid period ends and then becomes read-only. Data is kept for 90 days after that.",
  },
  {
    id: "invoices",
    title: "Invoices and tax details",
    body: "Every charge creates an invoice under Settings, then Billing history. Add a company name and tax number there before the next charge to have them printed on the invoice.",
  },
  {
    id: "password",
    title: "Resetting your password",
    body: "Choose Forgot password on the sign-in page and open the emailed link within one hour. Resetting a password signs you out on every other device.",
  },
  {
    id: "two-factor",
    title: "Two-factor authentication",
    body: "Turn on two-factor authentication under Profile, then Security, using an authenticator app. Save the recovery codes, because support cannot read them back to you.",
  },
  {
    id: "members",
    title: "Inviting and removing members",
    body: "Owners and admins invite members by email under Settings, then Members. Each active member uses one seat. Removing a member frees the seat at the next renewal.",
  },
  {
    id: "export",
    title: "Exporting your data",
    body: "Admins can export projects and comments as CSV or JSON under Settings, then Data. Large exports are prepared in the background and the download link is emailed to you.",
  },
  {
    id: "status",
    title: "Outages and service status",
    body: "Current incidents and maintenance windows are listed on the status page. Subscribe there to receive an email when an incident is opened or resolved.",
  },
];
