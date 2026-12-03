export default {
  marca: 'VertaTask for Google Workspace',
  atualizado: 'Last updated: {data}',
  nav: {
    privacidade: 'Privacy',
    termos: 'Terms of use',
    suporte: 'Support',
  },
  rodape: '{fantasia} · CNPJ {cnpj}',

  privacidade: {
    titulo: 'Privacy Policy',
    corpo: `## 1. About this Policy

This Policy explains how {razao}, registered under CNPJ {cnpj}, headquartered in {endereco}, doing business as {fantasia} ("we"), handles data in the **VertaTask for Google Workspace** app ("App"), in accordance with the Brazilian General Data Protection Law (Law No. 13,709/2018, "LGPD").

The App is for internal use only: it can only be installed by accounts in the company's domain, and it shows, in Google Chat and Google Docs, a summary of tasks from VertaTask, the company's own task management system.

## 2. What the App does

When someone pastes a link to a VertaTask task (\`app.revenuelab.com.br/tarefas?tarefa=...\`) into a Google Chat conversation or a Google Docs document, Google notifies the App, and the App returns a card with the task's title, status, assignees, due date, priority and subtasks, plus a button to open it in VertaTask.

## 3. Data the App receives from Google

For each pasted link, Google sends the App:

- the pasted link;
- the language of the account that pasted it, so the card is written in Portuguese or English;
- information about the Chat conversation: its type (direct message or space) and whether it allows people from outside the company;
- a token signed by Google, used only to confirm that the request came from Google.

The App does **not** read other messages in the conversation, the document's content, Drive files, emails, calendars or contacts.

## 4. Data the App shows

The card shows data from the task itself in VertaTask (title, status, client and list, assignees, due date, priority and number of subtasks). To protect this information:

- tasks in someone's personal list never show up: the card only says "Private task";
- in conversations with guests from outside the company, when Google does not say who is in the conversation, and in Google Docs (which may be shared with outside people), the card shows only the title, the status and the button.

## 5. How we use the data

We use the data received from Google **only to build the card** for that link. We do not store the content of the requests. Our hosting provider keeps technical logs (date, request address, conversation type and errors) for a few days, for security and troubleshooting.

We do not sell data, do not use it for advertising and do not train artificial intelligence models with it.

## 6. Limited Use of Google APIs

The use and transfer of information received from Google APIs follow the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy) and the [Google Workspace API User Data and Developer Policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy), including the Limited Use requirements.

## 7. Sharing and international transfer

Data only goes through the providers the App needs to work: Google (Chat, Docs and Workspace), Vercel (hosting) and Supabase (VertaTask database). They process data according to our instructions and their own policies, and some store or process data outside Brazil; in those cases, the transfer follows article 33 of the LGPD.

We may share data with authorities when required by law.

## 8. Security

Every request to the App is checked against Google's signature; requests without a valid token are rejected. Communication is encrypted, and access to VertaTask data follows the principle of least privilege.

## 9. Your rights

Under articles 18 and 20 of the LGPD, you may request confirmation of and access to your data, correction, anonymization, blocking or deletion, information about sharing, and review of automated decisions. You may also file a complaint with the Brazilian National Data Protection Authority (ANPD).

To stop using the App, uninstall it in Google Chat (or ask the Workspace administrator). Task data remains in VertaTask, according to the company's internal rules.

## 10. Changes

We may update this Policy to reflect changes in the App, the law or our providers. The current version is on this page, with the date at the top.

## 11. Contact

Data protection officer: **{dpo}**, at [{emailPrivacidade}](mailto:{emailPrivacidade}).`,
  },

  termos: {
    titulo: 'Terms of Use',
    corpo: `## 1. Acceptance

These Terms govern the use of the **VertaTask for Google Workspace** app ("App"), offered by {razao}, registered under CNPJ {cnpj}, headquartered in {endereco}, doing business as {fantasia} ("we"). By installing or using the App, you agree to these Terms and to the [Privacy Policy](/vertatask/privacidade).

## 2. Who the App is for

The App is for internal use. It can only be installed and used by company employees with a Google Workspace account in the company's domain, to work with VertaTask tasks.

## 3. What the App does

When you paste a link to a VertaTask task into Google Chat or Google Docs, the App shows a card with a summary of the task and a button to open it. The App does not create, change or delete tasks.

## 4. License

We grant you a limited, revocable, non-exclusive and non-transferable license to use the App while you are a company employee. You may not copy, modify, reverse engineer or try to access data or parts of the App that are not available to you.

## 5. Your responsibilities

- Task information is confidential to the company and its clients. Do not paste task links into conversations or documents with outside people unless necessary.
- Use the App in accordance with the company's internal policies, Google's policies and the law.
- Tell support if you notice any information shown to someone who should not see it.

## 6. Google services

The App runs inside Google Chat and Google Docs and depends on them. Changes, limits or unavailability of those services may affect the App, and their use follows Google's terms.

## 7. Availability and warranties

The App is provided as is, with no guarantee of uninterrupted or error-free operation. We may change, suspend or discontinue the App at any time, including to fix security issues.

## 8. Limitation of liability

To the extent permitted by law, we are not liable for indirect damages, lost profits or loss of data arising from the use of, or inability to use, the App.

## 9. Changes to these Terms

We may update these Terms. The current version is on this page, with the date at the top, and continuing to use the App after a change means accepting the new version.

## 10. Governing law and venue

These Terms are governed by the laws of Brazil. The courts of Goiânia/GO, Brazil, have jurisdiction.

## 11. Contact

Questions about these Terms: [{emailSuporte}](mailto:{emailSuporte}).`,
  },

  suporte: {
    titulo: 'Support',
    corpo: `## How to install

**Google Chat:** click **New chat**, search for **VertaTask** and choose **Install app**. If the Workspace administrator already installed it for the whole company, there is nothing to do.

**Google Docs:** the same app installed from the Google Workspace Marketplace (menu **Extensions → Add-ons**) also works in Docs.

## How to use

Paste a link to a VertaTask task (\`app.revenuelab.com.br/tarefas?tarefa=...\`) into a Chat message or a Docs document. In Chat, the card shows up below the message; in Docs, the link becomes a chip: hover over it to see the summary.

## The card did not show up

- Check that the app is installed in your Chat account (step above).
- The link must point to a task (with \`?tarefa=\` in the address).
- In conversations with people from outside the company and in Docs, the card shows only the title and the status, on purpose.
- Tasks in your personal list show up as "Private task".

## Contact support

Write to [{emailSuporte}](mailto:{emailSuporte}) with the task link, where you pasted it (Chat or Docs) and a screenshot, if possible.`,
  },
}
