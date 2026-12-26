# Vanshavali: consent wording and Privacy Policy for legal review

Date: 26 December 2026. Status: built and tested, **not deployed**. The wording is subject to final legal review.

The English and Hindi consent notice (section 2) is the owner's own text. The optional permissions and the guardian's statement (sections 3 and 4) were drafted during implementation and have not been seen by a lawyer. References to the Digital Personal Data Protection Act 2023 ("the Act") and the DPDP Rules 2025 are pointers for counsel to check, not advice.

## 1. Questions for counsel

The first four could change how the product works.

1. **Withdrawal and erasure.** Withdrawing closes the family trees to that person and stops messages, but does not by itself erase their details; the page says so and points to closing the account and the grievance address. Section 8(7) of the Act speaks of erasure when consent is withdrawn. Is a separate request acceptable, or must withdrawal start erasure?
2. **Verifying a parent.** Today it rests on a proven email address or mobile number, a statement of being 18 or older and the parent or guardian, and confirmation by the family (a recorded parent, or an admin who knows them). No identity document or DigiLocker token is used. Does this meet section 9 and Rule 10?
3. **Children before a parent answers.** The child's name, sex, year of birth and place in the tree stay visible to members; the profile photo, full birth date, school, events and everything else are limited to the tree's admins. May these be kept at all before consent?
4. **Living relatives who never answer.** The person adding them confirms consent or other lawful authority. The relative can be sent a private link to join, to say it is not them, or to ask to be removed. Is this a sufficient basis for the platform (open question Q13)?
5. **Items combined in the main notice.** It names photographs and contact details, which are also separate optional permissions, and it includes a confirmation about other people and children. Should any of these leave the main notice so that consent is specific?
6. **Required contents.** The notice does not mention the right to complain to the Data Protection Board, and it does not itemise data by purpose. The Privacy Policy covers both. Is a link enough under section 5 and Rule 3?
7. **Hindi checkbox line: grammar.** It begins "मैंने … समझ ली है" and ends "सहमति देता/देती हूँ", which needs its own subject. Suggested: "…पढ़ और समझ ली है तथा **मैं** निर्दिष्ट उद्देश्यों के लिए … स्वेच्छा से सहमति देता/देती हूँ।" It is implemented as supplied.
8. **Languages.** Only English and Hindi are offered. Section 5(3) refers to the languages of the Eighth Schedule. Are more needed at launch?
9. **Existing members.** They are shown the notice at sign-in and may choose "Not now"; until they answer, everything stays as it was. Is that right under section 5(2), and is a final date needed?
10. **How long consent records are kept.** For as long as the account row exists. When an account is closed, its name, email and mobile number are removed and the record remains without them. Is that acceptable?
11. **Family album photographs.** Refusing the photo permission, or a missing consent for a child, hides the photo beside the name, not other photographs in which the person appears. Is that clear enough and acceptable?
12. **Optional permissions and the guardian's statement.** Please approve or correct the drafts in sections 3 and 4, in both languages.

### Details the owner must supply

- The legal name and form of the organisation that runs Vanshavali.
- The name or role of the grievance officer.
- The time within which a grievance is answered.
- The PIN code of the correspondence address.
- A working mailbox for grievance@vanshavali.app and support@vanshavali.app. On 26 December 2026 the domain had no mail server (MX) record, so neither address could receive mail.

## 2. The consent notice

Version `2026-12-v1`. The checkbox is never ticked beforehand.

| English | हिन्दी |
|---|---|
| **Consent to Personal Data Processing** | **व्यक्तिगत जानकारी के उपयोग हेतु सहमति** |
| I voluntarily consent to Vanshavali collecting, storing and processing my personal information, including my name, contact details, family relationships, photographs and other information that I choose to provide, for creating, managing and preserving my family tree and family heritage. | मैं स्वेच्छा से वंशावली को अपनी व्यक्तिगत जानकारी, जिसमें मेरा नाम, संपर्क विवरण, पारिवारिक संबंध, तस्वीरें तथा मेरे द्वारा प्रदान की गई अन्य जानकारी शामिल हैं, को एकत्रित, सुरक्षित और संसाधित करने की सहमति देता/देती हूँ, ताकि मेरे परिवार की वंशावली एवं पारिवारिक विरासत का निर्माण, प्रबंधन और संरक्षण किया जा सके। |
| I understand that my information may be shared with authorised family members in accordance with applicable privacy settings and access permissions. | मैं समझता/समझती हूँ कि मेरी जानकारी गोपनीयता सेटिंग्स एवं निर्धारित अनुमतियों के अनुसार अधिकृत परिवार के सदस्यों के साथ साझा की जा सकती है। |
| I confirm that, when providing information about other individuals, I have obtained their consent or have other lawful authority to provide such information. For children, the required verifiable consent of a parent or lawful guardian must be obtained. | मैं पुष्टि करता/करती हूँ कि अन्य व्यक्तियों की जानकारी प्रदान करते समय मैंने उनकी सहमति प्राप्त की है अथवा मुझे ऐसा करने का वैधानिक अधिकार है। बच्चों की जानकारी के लिए माता-पिता या वैध अभिभावक की आवश्यक सत्यापन योग्य सहमति प्राप्त की जानी चाहिए। |
| I understand that I may manage my privacy settings, request access, correction or deletion of my personal information, and withdraw my consent at any time, subject to applicable law. | मैं समझता/समझती हूँ कि लागू कानून के अधीन मैं अपनी गोपनीयता सेटिंग्स बदल सकता/सकती हूँ, अपनी व्यक्तिगत जानकारी प्राप्त करने, उसमें सुधार करने या उसे हटाने का अनुरोध कर सकता/सकती हूँ तथा किसी भी समय अपनी सहमति वापस ले सकता/सकती हूँ। |
| For further information, please refer to the Privacy Policy or contact grievance@vanshavali.app. | अधिक जानकारी के लिए गोपनीयता नीति देखें अथवा grievance@vanshavali.app पर संपर्क करें। |
| ☐ I have read and understood the above consent notice and voluntarily consent to the processing of my personal data for the stated purposes. | ☐ मैंने उपरोक्त सहमति सूचना पढ़ और समझ ली है तथा निर्दिष्ट उद्देश्यों के लिए अपनी व्यक्तिगत जानकारी के उपयोग की स्वेच्छा से सहमति देता/देती हूँ। |

## 3. Optional permissions (draft)

Shown below the main consent under "Your choice / आपकी इच्छा", each with its own box, none ticked. Refusing one does not limit the service.

| Permission | English | हिन्दी |
|---|---|---|
| Contact details | **My phone, email and address.** Relatives may see them, as my privacy settings allow. Without this, only I and the tree's owner can. | **मेरा फ़ोन, ईमेल और पता।** मेरी गोपनीयता सेटिंग के अनुसार रिश्तेदार इन्हें देख सकते हैं। इसके बिना केवल मैं और वंशवृक्ष के स्वामी इन्हें देख सकेंगे। |
| Birth details | **My birth details.** My full birth date, time and place may be used for birthdays, the family calendar and Jyotish details. Without this, only I and the tree's owner see them, and relatives get no birthday reminder for me. | **मेरे जन्म का विवरण।** मेरी पूरी जन्मतिथि, समय और स्थान का उपयोग जन्मदिन, पारिवारिक कैलेंडर और ज्योतिष विवरण के लिए हो सकता है। इसके बिना इन्हें केवल मैं और वंशवृक्ष के स्वामी देख सकेंगे, और रिश्तेदारों को मेरे जन्मदिन की याद नहीं दिलाई जाएगी। |
| Community | **My gotra, community and religion.** Relatives may see what is recorded about my gotra, kuldevta, community and religion. Without this, only I and the tree's owner can. | **मेरा गोत्र, समुदाय और धर्म।** मेरे गोत्र, कुलदेवता, समुदाय और धर्म के बारे में जो दर्ज है, उसे रिश्तेदार देख सकते हैं। इसके बिना केवल मैं और वंशवृक्ष के स्वामी उसे देख सकेंगे। |
| Profile photo | **My profile photo.** My photo may appear beside my name in the family tree. Without this, only I see it there. | **मेरी प्रोफ़ाइल तस्वीर।** वंशवृक्ष में मेरे नाम के साथ मेरी तस्वीर दिख सकती है। इसके बिना वहाँ वह केवल मुझे दिखेगी। |
| Messages | **Reminders and the family letter.** Vanshavali may send me the reminders and the weekly family letter that I turn on, by email, SMS or WhatsApp. Without this, none are sent. Sign-in and security messages are always sent. | **याद दिलाने वाले संदेश और पारिवारिक पत्र।** मेरे चालू किए गए याद दिलाने वाले संदेश और साप्ताहिक पारिवारिक पत्र वंशावली मुझे ईमेल, SMS या WhatsApp से भेज सकती है। इसके बिना ये नहीं भेजे जाएँगे। साइन इन और सुरक्षा के संदेश हमेशा भेजे जाते हैं। |

## 4. Other statements

| When | English | हिन्दी |
|---|---|---|
| Before adding relatives, once for each tree (the third paragraph of the notice). Version `2026-12-v2` | I confirm that, when providing information about other individuals, I have obtained their consent or have other lawful authority to provide such information. For children, the required verifiable consent of a parent or lawful guardian must be obtained. | मैं पुष्टि करता/करती हूँ कि अन्य व्यक्तियों की जानकारी प्रदान करते समय मैंने उनकी सहमति प्राप्त की है अथवा मुझे ऐसा करने का वैधानिक अधिकार है। बच्चों की जानकारी के लिए माता-पिता या वैध अभिभावक की आवश्यक सत्यापन योग्य सहमति प्राप्त की जानी चाहिए। |
| A parent or guardian, for a child (draft). Version `2026-12-v1` | I am this child's parent or lawful guardian, and I am 18 or older. I consent to this private family tree keeping the child's name, family relationships and the other details our family adds, shown only to the people the tree's privacy settings allow. I can withdraw this consent or ask for the child's details to be erased at any time. | मैं इस बच्चे का/की माता-पिता या वैध अभिभावक हूँ और मेरी आयु 18 वर्ष या अधिक है। मैं सहमति देता/देती हूँ कि यह निजी वंशवृक्ष बच्चे का नाम, पारिवारिक संबंध और हमारे परिवार द्वारा जोड़ी गई अन्य जानकारी रखे, और वह केवल उन्हीं लोगों को दिखे जिन्हें वंशवृक्ष की गोपनीयता सेटिंग अनुमति देती है। यह सहमति कभी भी वापस ली जा सकती है, और बच्चे की जानकारी मिटाने का अनुरोध कभी भी किया जा सकता है। |
| A relative who joins as themselves by a private link. Version `2026-12-v1` | This is me. I agree that this private family tree may keep my name and family details, shown only to the people my privacy settings allow. I can withdraw this consent or ask for my details to be erased at any time. | यह मैं हूँ। मैं सहमत हूँ कि यह निजी वंशवृक्ष मेरा नाम और मेरी पारिवारिक जानकारी रखे, और वह केवल उन्हीं लोगों को दिखे जिन्हें मेरी गोपनीयता सेटिंग अनुमति देती है। यह सहमति कभी भी वापस ली जा सकती है, और मेरी जानकारी मिटाने का अनुरोध कभी भी किया जा सकता है। |

## 5. How it works

| Subject | What the software does |
|---|---|
| New account | The notice appears after the email address or mobile number is confirmed. No family tree opens until it is accepted; the server refuses, not only the page. |
| Existing member | Sees the revised notice at sign-in, with "Not now" for that visit. Nothing is removed while they have not answered. |
| New version of the wording | Members are asked again. The earlier record stays with the words they accepted then. |
| Optional permissions | Contact details and address; birth details; gotra, community and religion: when not allowed, only the person and the tree's owner see them. Profile photo: only the person sees it beside their name. Messages: reminders and the family letter are not sent. They apply to the profile linked to the account and never show more than the privacy settings allow. |
| Withdrawal | My account, "My permissions": a switch for each optional permission and one button for the main consent, confirmed once, no reason asked, effective at once. It also ends calendar links and messages. Withdrawing leaves the trees closed until the person consents again. |
| A child | A person recorded as born less than 18 years ago. Until a parent or guardian consents, members see only the name, sex, year of birth and place in the tree. A recorded parent's consent counts at once. Anybody else's consent, by a private link that works once within seven days, counts after an admin who is not the same person confirms knowing them. It gives no access to the tree. The guardian can withdraw it or ask for the child's removal. |
| Other relatives | A private link lets them join, say "this is not me", or ask to be removed. Admins see who has agreed, who was asked and who was not, on one page. |

## 6. What is recorded

| Item | Kept |
|---|---|
| Exact wording accepted | The full text, and a SHA-256 checksum of it |
| Version and language | Yes |
| Time | When given, when replaced by a newer version, when withdrawn |
| Who | The account; for a child also the guardian, the child's profile, how the guardian was verified and which admin confirmed |
| How | On the notice, by a switch in My account, or by turning a reminder on. A refusal is recorded as a refusal, never as a consent |
| Internet address | Not in the consent record. The security record has it for one year |
| Who can read it | The person, in My account, with the wording. No page shows a member's consent history to anybody else |

Earlier consents for trees and claims were linked to their exact wording again during the database change. A consent record is never edited; only the time it was replaced or withdrawn is added.

## 7. Known limits

- A tree admin with two accounts, or two people acting together, could give a false guardian's consent.
- Files already downloaded and messages already sent cannot be recalled.
- Age is the date the family recorded; it is not checked against a document.
- The Hindi texts of the Privacy Policy, optional permissions and guardian's statement have not been reviewed by a native-language editor.

## 8. Privacy Policy (English)

_Last updated: 26 December 2026_

Vanshavali is a private archive for Indian family history. This notice explains what we collect when you visit or use it, why, who else is involved, how long we keep it and what you can do about it. It describes what the software actually does today.

### What we collect

- Your account: your name, your email address if you give one, and a one-way scrambled form of your password (we cannot read your password). Your language choice and, if you turn it on, your two-step sign-in secret.
- If you sign in with your mobile number: the number, which we encrypt, and when you last confirmed it. If you try to sign in and do not finish, the number is deleted within a few days.
- If you sign in with Google: only Google's fixed identifier for you and the email address at the time you linked it. We do not receive your Google password, contacts or photo.
- When you sign in: the time, the internet (IP) address and the browser you used, so that you can see and sign out of your devices and so that we can detect misuse.
- Family records that you and your relatives add to a tree: names, relationships, dates, places, life events, stories, traditions, addresses and contact details of family members, photos, documents and voice recordings, with the names you mark on photos and the words you write down from recordings. The microphone is used only after you press Record and your browser asks you.
- If a relative answers a question you send by link: their answer and the name they write. They need no account, and we do not save their internet address with the answer. An answer you do not use is deleted.
- If you turn on reminders or the weekly family letter: which ones, the day and hour, and what was sent to you and when (not the text of the letter). For SMS or WhatsApp also your phone number, which we encrypt and confirm before use.
- A security record of important actions in a tree (who did what and when, with the internet address and browser used), so that families can see changes and we can investigate misuse.

### Your consent

We ask for your consent before your family tree opens. The full wording, in English and Hindi, is on the consent page and in your account.

- One main consent, for creating, managing and keeping your family tree. Without it, your family trees do not open.
- Five separate, optional permissions about your own profile: your contact details and address; your birth details; your gotra, community and religion; your profile photo; and reminders and the family letter. None is ticked beforehand. If you leave one out, relatives do not see those details, or those messages are not sent.
- The profile photo permission is about the photo beside your name. Photos in which you appear in family albums follow the album's own settings. Ask the person who added one, or an admin, to remove it.
- You can withdraw any of these at any time in My account, under “My permissions”, without giving a reason. Withdrawing the main consent closes your family trees for you at once and stops reminders, letters and calendar links. It does not erase anything by itself; to have your details erased, close your account or write to us.
- For every answer we keep the exact wording, its version and language, the time, your account and, if you withdraw, when. You can read all of it in My account.
- Before you add other people to a tree, we ask you to confirm that you have their consent or other lawful authority. A living relative can be sent a private link to join, to say it is not them, or to ask to be removed.
- If you joined before this notice, we ask you once. Until you answer, everything stays as it was.

### How family records are protected

- Every tree is private and invite-only. Only the people the tree's admins invite can see it, and each person's details have their own privacy level.
- Living relatives are protected by default: full birth date, birth time, address and contact details are visible only to the tree's admins unless someone with the right permission chooses otherwise.
- Children under 18 are never shown on a public page, whatever the settings say.
- Public pages are off by default. If a tree owner turns them on, they show only people who have died and who have been marked public one by one, with year-only dates.
- Postal addresses, contact details, phone numbers and uploaded files are stored encrypted. Uploaded files are checked for malware before they are stored.

### What we do not do

- We do not sell your data or anyone's family records, and we show no advertising.
- We use no third-party analytics, advertising or tracking scripts.
- Our emails contain no tracking images and no rewritten links.
- Text in uploaded documents is read by software running on our own servers. We do not send your documents to outside AI services. Anything the software reads stays a suggestion until a person in the family confirms it. No software recognises faces in your photos or turns your recordings into text: people in the family add those names and words by hand.
- We never guess caste, community, gotra or religion from surnames, places or relatives.
- We ask search engines not to index the site.

### Who else handles data

We use a small number of service providers, only for the purpose shown:

- Our hosting provider stores the database, files and encrypted backups in a data centre region in India.
- An email delivery service sends account emails (verification, password reset) and, if you choose, reminder emails and the weekly family letter. The letter contains names and dates you can already see in the tree.
- If you sign in with your mobile number or turn on SMS or WhatsApp reminders, a messaging provider receives your phone number and a short message (a sign-in code, a reminder, or word that your request to join was approved) that contains no names or places.
- Google, only if you choose to sign in with Google.
- A payment provider, only if you choose to make a voluntary contribution (see below).

We may disclose information if Indian law requires it.

### Cookies and storage in your browser

We use only first-party cookies and browser storage. None of them follow you to other websites.

- vsh_session: keeps you signed in. It ends after 14 days without use, and after 30 days at most.
- vsh_csrf: protects your account from forged requests made by other websites.
- vsh_impact_visitor: only if anonymous visitor counting is switched on (see the next section). It lasts 90 days.
- vsh_lang (browser storage): remembers the language you chose.
- vsh_recent_… (browser storage): the internal reference numbers of people you looked at recently, so the app can offer them again. It holds no names.
- vsh.treeDraft (this browser, up to 48 hours): the names you type into the “plant your family tree” preview on the home page. It is never sent to us on its own. It is erased when you save your tree, clear the names or sign out, and at the latest when you next open the site after 48 hours.
- vsh_notice_later (this browser tab): remembers that you chose “Not now” on the consent page, until you close the tab.

### Anonymous visitor count

- We may show how many different browsers visited in the last 30 days. This is switched off unless we turn it on, and is shown on the home page only while it is on.
- When it is on, your browser gets a random code in the vsh_impact_visitor cookie. It contains nothing about you and is never linked to your account. Only a scrambled form of it is added to a daily count that cannot list or return individual visitors. Those counts are deleted after 35 days.
- If your browser sends Global Privacy Control or Do Not Track, you are not counted and get no cookie. You can also delete the cookie at any time.
- The number is an estimate of browsers, not people: different devices, private windows and cleared cookies count separately.

### How long we keep data

- Family records stay in the tree until someone with permission removes or erases them. Removed records can be restored by a tree admin for a while; erasing a profile cannot be undone.
- Links in our emails expire: email verification after 48 hours and password reset after 1 hour. The link that stops the weekly letter works for about a year and can do nothing else.
- Our servers' operational logs record only the type of request, never its contents, cookies or your internet address, and our web server keeps no access log.
- Sign-in records (time, internet address and browser) are deleted one year after the session ends. In the security record of actions, the internet address and browser are erased after one year; the record of who did what and when stays with the family's tree.
- Records of consent are kept, with the date of any withdrawal, as long as the account record exists, so that we can show what was agreed. After an account is closed they are no longer linked to a name, email address or mobile number.
- Backups are encrypted before they leave the database server and are kept in India.

### Your choices and rights

- Say “This is me” on your own profile in a family tree, and then control its privacy yourself.
- If someone sends you an invitation link and it is about you, you can choose “Remove me”: your profile is hidden from everyone except the tree's admins straight away, and they are asked to erase it.
- Ask the tree's admins to correct, hide or erase anything about you. Erasing a profile is permanent and leaves only an anonymous placeholder.
- Download your family tree as a GEDCOM file, the standard format used by family-history software.
- Take back, in My account, any consent you gave: your own, the statement you gave when you started adding relatives, or your consent for a child.
- Close your account from your account page. We remove your name, email address and mobile number from it, sign you out everywhere and remove you from every tree. Records you added stay with the family's tree unless they are erased.

### Children

You must be 18 or older to join a tree as yourself. Family members may add children to a private tree, and a parent or lawful guardian is asked to consent. Until they do, only the tree's admins see more about the child than the name, sex, year of birth and place in the tree. The parent or guardian signs in with their own confirmed email address or mobile number, states that they are 18 or older and the parent or guardian, and is either already recorded as the parent in the tree or confirmed by an admin who knows them. We do not ask for identity documents. They can take the consent back or ask for the child's details to be erased at any time. Children are never shown on public pages.

### Voluntary contributions

If contributions are available, choosing an amount opens the payment provider's own secure page. We do not receive or store your card, UPI or bank details. Contributing never changes who can see any family records.

### Changes to this notice

When we change how we handle data, we update this page and the date at the top.

### Contact us

For any privacy question or request, write to grievance@vanshavali.app.

If you are not satisfied with how we handle a complaint, you may complain to the Data Protection Board of India.

- Grievance: grievance@vanshavali.app
- Support: support@vanshavali.app
- WhatsApp: +91 95603 04690
- Unit No. 905, 9th Floor, NX One Tower, Plot No. 17, Tech Zone IV, Greater Noida West, Gautam Buddha Nagar, Uttar Pradesh, India

## 9. गोपनीयता नीति (Privacy Policy, हिन्दी)

_अंतिम अद्यतन: 26 दिसंबर 2026_

वंशावली भारतीय पारिवारिक इतिहास का एक निजी संग्रह है। यह सूचना बताती है कि जब आप इसे देखते या इस्तेमाल करते हैं तो हम कौन-सी जानकारी लेते हैं, क्यों लेते हैं, और कौन इससे जुड़ा है। यह भी बताती है कि हम इसे कितने समय तक रखते हैं और आप क्या कर सकते हैं। इसमें वही लिखा है जो सॉफ़्टवेयर आज सचमुच करता है।

### हम क्या जानकारी लेते हैं

- आपका खाता: आपका नाम, आपका ईमेल पता (अगर आप दें) और आपके पासवर्ड का एकतरफ़ा बदला हुआ रूप (हम आपका पासवर्ड पढ़ नहीं सकते)। आपकी चुनी हुई भाषा, और अगर आप चालू करें तो दो-चरणीय साइन-इन की गुप्त कुंजी।
- अगर आप मोबाइल नंबर से साइन इन करते हैं: आपका नंबर, जिसे हम एन्क्रिप्ट करते हैं, और आपने उसकी पिछली पुष्टि कब की। अगर आप साइन इन शुरू करके पूरा नहीं करते, तो नंबर कुछ ही दिनों में मिटा दिया जाता है।
- अगर आप Google से साइन इन करते हैं: केवल आपके लिए Google का स्थायी पहचान-अंक और जोड़ते समय का ईमेल पता। हमें आपका Google पासवर्ड, संपर्क या फ़ोटो नहीं मिलते।
- जब आप साइन इन करते हैं: समय, इंटरनेट (IP) पता और इस्तेमाल किया गया ब्राउज़र, ताकि आप अपने डिवाइस देख सकें और उनसे साइन आउट कर सकें, और हम दुरुपयोग पकड़ सकें।
- आप और आपके परिजन वंशवृक्ष में जो पारिवारिक रिकॉर्ड जोड़ते हैं: नाम, रिश्ते, तिथियाँ, स्थान, जीवन की घटनाएँ, कहानियाँ, परंपराएँ, परिजनों के पते और संपर्क विवरण, फ़ोटो, दस्तावेज़ और आवाज़ की रिकॉर्डिंग, साथ ही फ़ोटो पर आपके लगाए नाम और रिकॉर्डिंग से लिखे गए शब्द। माइक तभी इस्तेमाल होता है जब आप रिकॉर्ड का बटन दबाते हैं और आपका ब्राउज़र आपसे अनुमति लेता है।
- अगर कोई परिजन आपके भेजे लिंक पर सवाल का जवाब देते हैं: उनका जवाब और उनका लिखा नाम। उन्हें खाता नहीं चाहिए, और हम जवाब के साथ उनका इंटरनेट पता नहीं सहेजते। जो जवाब आप नहीं जोड़ते, वह मिटा दिया जाता है।
- अगर आप अनुस्मारक या परिवार की साप्ताहिक चिट्ठी चालू करते हैं: आपने क्या चुना, दिन और समय, और आपको क्या और कब भेजा गया (चिट्ठी का पाठ नहीं)। SMS या WhatsApp के लिए आपका फ़ोन नंबर भी, जिसे हम एन्क्रिप्ट करते हैं और इस्तेमाल से पहले पुष्टि करते हैं।
- वंशवृक्ष में हुए महत्वपूर्ण कामों का सुरक्षा रिकॉर्ड (किसने क्या और कब किया, इस्तेमाल हुए इंटरनेट पते और ब्राउज़र के साथ), ताकि परिवार बदलाव देख सकें और हम दुरुपयोग की जाँच कर सकें।

### आपकी सहमति

आपका वंशवृक्ष खुलने से पहले हम आपकी सहमति माँगते हैं। अंग्रेज़ी और हिंदी में पूरे शब्द सहमति पेज पर और आपके खाते में हैं।

- एक मुख्य सहमति, आपके वंशवृक्ष को बनाने, संभालने और सुरक्षित रखने के लिए। इसके बिना आपके वंशवृक्ष नहीं खुलते।
- आपकी अपनी प्रोफ़ाइल के बारे में पाँच अलग, वैकल्पिक अनुमतियाँ: आपके संपर्क विवरण और पता; आपके जन्म का विवरण; आपका गोत्र, समुदाय और धर्म; आपकी प्रोफ़ाइल तस्वीर; और याद दिलाने वाले संदेश व पारिवारिक पत्र। कोई भी पहले से चुनी हुई नहीं होती। जिसे आप छोड़ दें, वह जानकारी परिजनों को नहीं दिखती, या वे संदेश नहीं भेजे जाते।
- प्रोफ़ाइल तस्वीर की अनुमति आपके नाम के साथ दिखने वाली तस्वीर के लिए है। पारिवारिक एल्बम की जिन तस्वीरों में आप हैं, वे एल्बम की सेटिंग के अनुसार दिखती हैं। उन्हें हटवाने के लिए जोड़ने वाले व्यक्ति या एडमिन से कहें।
- आप इनमें से कुछ भी, कभी भी, बिना कारण बताए “मेरा खाता” में “मेरी अनुमतियाँ” के अंतर्गत वापस ले सकते हैं। मुख्य सहमति वापस लेने पर आपके वंशवृक्ष तुरंत आपके लिए बंद हो जाते हैं और याद दिलाने वाले संदेश, पत्र और कैलेंडर लिंक रुक जाते हैं। इससे अपने-आप कुछ मिटता नहीं; जानकारी मिटवाने के लिए अपना खाता बंद करें या हमें लिखें।
- हर उत्तर के लिए हम सटीक शब्द, उनका संस्करण और भाषा, समय, आपका खाता और वापस लेने पर उसका समय रखते हैं। यह सब आप “मेरा खाता” में पढ़ सकते हैं।
- वंशवृक्ष में दूसरे लोगों को जोड़ने से पहले हम आपसे पुष्टि लेते हैं कि आपके पास उनकी सहमति या अन्य वैधानिक अधिकार है। जीवित परिजन को एक निजी लिंक भेजा जा सकता है, जिससे वे जुड़ सकते हैं, बता सकते हैं कि यह वे नहीं हैं, या हटाए जाने का अनुरोध कर सकते हैं।
- अगर आप इस सूचना से पहले जुड़े थे, तो हम आपसे एक बार पूछते हैं। आपके उत्तर तक सब कुछ पहले जैसा रहता है।

### पारिवारिक रिकॉर्ड कैसे सुरक्षित रहते हैं

- हर वंशवृक्ष निजी है और केवल आमंत्रण से खुलता है। इसे वही लोग देख सकते हैं जिन्हें वंशवृक्ष के एडमिन आमंत्रित करें, और हर व्यक्ति की जानकारी का अपना गोपनीयता स्तर होता है।
- जीवित परिजन डिफ़ॉल्ट रूप से सुरक्षित रहते हैं: पूरी जन्म तिथि, जन्म समय, पता और संपर्क विवरण केवल वंशवृक्ष के एडमिन देख सकते हैं, जब तक सही अनुमति वाला कोई व्यक्ति कुछ और न चुने।
- 18 वर्ष से कम आयु के बच्चे किसी भी सार्वजनिक पृष्ठ पर कभी नहीं दिखते, सेटिंग चाहे जो हो।
- सार्वजनिक पृष्ठ डिफ़ॉल्ट रूप से बंद रहते हैं। अगर वंशवृक्ष का स्वामी इन्हें चालू करे, तो इनमें केवल वे दिवंगत लोग दिखते हैं जिन्हें एक-एक करके सार्वजनिक चुना गया हो, और तिथियों में केवल वर्ष दिखता है।
- डाक पते, संपर्क विवरण, फ़ोन नंबर और अपलोड की गई फ़ाइलें एन्क्रिप्ट करके रखी जाती हैं। अपलोड की गई फ़ाइलें रखने से पहले मैलवेयर के लिए जाँची जाती हैं।

### हम क्या नहीं करते

- हम आपकी जानकारी या किसी के पारिवारिक रिकॉर्ड नहीं बेचते, और कोई विज्ञापन नहीं दिखाते।
- हम किसी बाहरी कंपनी की एनालिटिक्स, विज्ञापन या ट्रैकिंग स्क्रिप्ट का इस्तेमाल नहीं करते।
- हमारे ईमेल में कोई ट्रैकिंग छवि या बदले हुए लिंक नहीं होते।
- अपलोड किए गए दस्तावेज़ों का पाठ हमारे अपने सर्वर पर चलने वाला सॉफ़्टवेयर पढ़ता है। हम आपके दस्तावेज़ बाहरी AI सेवाओं को नहीं भेजते। सॉफ़्टवेयर जो पढ़ता है, वह तब तक केवल सुझाव रहता है जब तक परिवार का कोई व्यक्ति उसकी पुष्टि न करे। कोई सॉफ़्टवेयर आपकी फ़ोटो में चेहरे नहीं पहचानता और न ही रिकॉर्डिंग को लिखित शब्दों में बदलता है: ये नाम और शब्द परिवार के लोग ख़ुद जोड़ते हैं।
- हम उपनाम, स्थान या रिश्तेदारों से जाति, समुदाय, गोत्र या धर्म का अनुमान कभी नहीं लगाते।
- हम सर्च इंजनों से कहते हैं कि वे इस साइट को अपनी खोज में शामिल न करें।

### और कौन जानकारी संभालता है

हम कुछ ही सेवा प्रदाताओं का इस्तेमाल करते हैं, और केवल बताए गए काम के लिए:

- हमारा होस्टिंग प्रदाता डेटाबेस, फ़ाइलें और एन्क्रिप्टेड बैकअप भारत के एक डेटा सेंटर क्षेत्र में रखता है।
- एक ईमेल सेवा खाते से जुड़े ईमेल (पुष्टि, पासवर्ड रीसेट) और, अगर आप चुनें, अनुस्मारक ईमेल और परिवार की साप्ताहिक चिट्ठी भेजती है। चिट्ठी में वही नाम और तारीख़ें होती हैं जो आप वंशवृक्ष में पहले से देख सकते हैं।
- अगर आप मोबाइल नंबर से साइन इन करते हैं या SMS या WhatsApp अनुस्मारक चालू करते हैं, तो एक मैसेजिंग प्रदाता को आपका फ़ोन नंबर और एक छोटा संदेश (साइन-इन कोड, अनुस्मारक, या जुड़ने का अनुरोध स्वीकार होने की सूचना) मिलता है जिसमें कोई नाम या स्थान नहीं होता।
- Google, केवल तब जब आप Google से साइन इन करना चुनें।
- एक भुगतान प्रदाता, केवल तब जब आप स्वेच्छा से सहयोग राशि देना चुनें (नीचे देखें)।

अगर भारतीय कानून के तहत ज़रूरी हो, तो हम जानकारी दे सकते हैं।

### आपके ब्राउज़र में कुकी और संग्रहण

हम केवल अपनी (फ़र्स्ट-पार्टी) कुकी और ब्राउज़र संग्रहण का इस्तेमाल करते हैं। इनमें से कोई भी दूसरी वेबसाइटों पर आपका पीछा नहीं करती।

- vsh_session: आपको साइन इन रखती है। 14 दिन इस्तेमाल न होने पर, और ज़्यादा से ज़्यादा 30 दिन बाद, यह समाप्त हो जाती है।
- vsh_csrf: दूसरी वेबसाइटों के नकली अनुरोधों से आपके खाते की रक्षा करती है।
- vsh_impact_visitor: केवल तब, जब गुमनाम आगंतुक गिनती चालू हो (अगला भाग देखें)। यह 90 दिन तक रहती है।
- vsh_lang (ब्राउज़र संग्रहण): आपकी चुनी हुई भाषा याद रखता है।
- vsh_recent_… (ब्राउज़र संग्रहण): हाल में देखे गए लोगों के आंतरिक संदर्भ-अंक, ताकि ऐप उन्हें फिर से सुझा सके। इसमें कोई नाम नहीं होता।
- vsh.treeDraft (यही ब्राउज़र, अधिकतम 48 घंटे): मुख पृष्ठ पर “अपना वंशवृक्ष लगाएँ” पूर्वावलोकन में आपके लिखे नाम। ये अपने-आप हमें कभी नहीं भेजे जाते। वंशवृक्ष सहेजने, नाम मिटाने या साइन आउट करने पर ये मिट जाते हैं, और 48 घंटे के बाद साइट अगली बार खुलते ही मिट जाते हैं।
- vsh_notice_later (यही ब्राउज़र टैब): याद रखता है कि आपने सहमति पेज पर “अभी नहीं” चुना, जब तक आप टैब बंद न करें।

### गुमनाम आगंतुक गिनती

- हम दिखा सकते हैं कि पिछले 30 दिनों में कितने अलग-अलग ब्राउज़रों से साइट देखी गई। यह तब तक बंद रहती है जब तक हम इसे चालू न करें, और चालू रहने पर ही मुख पृष्ठ पर दिखती है।
- चालू होने पर आपके ब्राउज़र को vsh_impact_visitor कुकी में एक यादृच्छिक कोड मिलता है। इसमें आपके बारे में कुछ नहीं होता और यह कभी आपके खाते से नहीं जोड़ा जाता। इसका केवल बदला हुआ रूप एक दैनिक गिनती में जुड़ता है, जिससे अलग-अलग आगंतुकों की सूची न बनाई जा सकती है, न उन्हें वापस निकाला जा सकता है। ये गिनतियाँ 35 दिन बाद मिटा दी जाती हैं।
- अगर आपका ब्राउज़र Global Privacy Control या Do Not Track भेजता है, तो आपको नहीं गिना जाता और कोई कुकी नहीं दी जाती। आप कुकी को कभी भी मिटा भी सकते हैं।
- यह संख्या ब्राउज़रों का अनुमान है, लोगों का नहीं: अलग-अलग डिवाइस, प्राइवेट विंडो और मिटाई गई कुकी अलग-अलग गिनी जाती हैं।

### हम जानकारी कितने समय रखते हैं

- पारिवारिक रिकॉर्ड तब तक वंशवृक्ष में रहते हैं जब तक अनुमति वाला कोई व्यक्ति उन्हें हटा या मिटा न दे। हटाए गए रिकॉर्ड कुछ समय तक वंशवृक्ष के एडमिन वापस ला सकते हैं; किसी प्रोफ़ाइल को मिटाना वापस नहीं हो सकता।
- हमारे ईमेल के लिंक समाप्त हो जाते हैं: ईमेल पुष्टि का लिंक 48 घंटे बाद और पासवर्ड रीसेट का लिंक 1 घंटे बाद। साप्ताहिक चिट्ठी बंद करने वाला लिंक लगभग एक वर्ष चलता है और उससे और कुछ नहीं हो सकता।
- हमारे सर्वर के संचालन लॉग केवल अनुरोध का प्रकार दर्ज करते हैं, उसकी सामग्री, कुकी या आपका इंटरनेट पता कभी नहीं; और हमारा वेब सर्वर कोई एक्सेस लॉग नहीं रखता।
- साइन-इन के रिकॉर्ड (समय, इंटरनेट पता और ब्राउज़र) सत्र समाप्त होने के एक वर्ष बाद मिटा दिए जाते हैं। कामों के सुरक्षा रिकॉर्ड में इंटरनेट पता और ब्राउज़र एक वर्ष बाद मिटा दिए जाते हैं; किसने क्या और कब किया, यह रिकॉर्ड परिवार के वंशवृक्ष के साथ बना रहता है।
- सहमति के रिकॉर्ड, वापस लेने की तिथि सहित, तब तक रखे जाते हैं जब तक खाते का रिकॉर्ड रहता है, ताकि दिखाया जा सके कि किस बात पर सहमति हुई थी। खाता बंद होने के बाद वे किसी नाम, ईमेल पते या मोबाइल नंबर से जुड़े नहीं रहते।
- बैकअप डेटाबेस सर्वर से निकलने से पहले एन्क्रिप्ट किए जाते हैं और भारत में ही रखे जाते हैं।

### आपके विकल्प और अधिकार

- किसी वंशवृक्ष में अपनी प्रोफ़ाइल पर “यह मैं हूँ” कहें और फिर उसकी गोपनीयता खुद तय करें।
- अगर कोई आपको आमंत्रण का लिंक भेजे और वह आपके बारे में हो, तो आप “मुझे हटाएँ” चुन सकते हैं: आपकी प्रोफ़ाइल तुरंत वंशवृक्ष के एडमिन को छोड़कर सबसे छिप जाती है, और उनसे इसे मिटाने को कहा जाता है।
- अपने बारे में कुछ भी सुधारने, छिपाने या मिटाने के लिए वंशवृक्ष के एडमिन से कहें। प्रोफ़ाइल मिटाना स्थायी है और उसकी जगह केवल एक गुमनाम चिह्न रह जाता है।
- अपना वंशवृक्ष GEDCOM फ़ाइल के रूप में डाउनलोड करें, जो पारिवारिक इतिहास के सॉफ़्टवेयर का मानक प्रारूप है।
- “मेरा खाता” में अपनी दी हुई कोई भी सहमति वापस लें: अपनी, परिजनों को जोड़ना शुरू करते समय दिया गया कथन, या किसी बच्चे के लिए दी गई सहमति।
- अपने खाते के पृष्ठ से खाता बंद करें। हम उससे आपका नाम, ईमेल पता और मोबाइल नंबर हटा देते हैं, हर जगह से साइन आउट कर देते हैं और आपको हर वंशवृक्ष से हटा देते हैं। आपके जोड़े गए रिकॉर्ड, जब तक मिटाए न जाएँ, परिवार के वंशवृक्ष में बने रहते हैं।

### बच्चे

वंशवृक्ष से स्वयं जुड़ने के लिए आपकी आयु 18 वर्ष या उससे अधिक होनी चाहिए। परिवार के सदस्य निजी वंशवृक्ष में बच्चों को जोड़ सकते हैं, और माता-पिता या वैध अभिभावक से सहमति माँगी जाती है। उनकी सहमति तक बच्चे के नाम, लिंग, जन्म वर्ष और वंशवृक्ष में स्थान के अलावा जानकारी केवल एडमिन देखते हैं। माता-पिता या अभिभावक अपने पुष्टि किए हुए ईमेल पते या मोबाइल नंबर से साइन इन करते हैं, बताते हैं कि उनकी आयु 18 वर्ष या अधिक है और वे माता-पिता या अभिभावक हैं; और या तो वे वंशवृक्ष में पहले से माता-पिता के रूप में दर्ज होते हैं या उन्हें जानने वाले एडमिन पुष्टि करते हैं। हम पहचान पत्र नहीं माँगते। वे कभी भी सहमति वापस ले सकते हैं या बच्चे की जानकारी मिटाने का अनुरोध कर सकते हैं। बच्चे सार्वजनिक पृष्ठों पर कभी नहीं दिखते।

### स्वैच्छिक सहयोग

अगर सहयोग की सुविधा उपलब्ध हो, तो राशि चुनने पर भुगतान प्रदाता का अपना सुरक्षित पृष्ठ खुलता है। हमें आपके कार्ड, UPI या बैंक का विवरण नहीं मिलता और हम उसे नहीं रखते। सहयोग देने से यह कभी नहीं बदलता कि कौन-से पारिवारिक रिकॉर्ड कौन देख सकता है।

### इस सूचना में बदलाव

जब हम जानकारी संभालने का तरीका बदलेंगे, तो यह पृष्ठ और ऊपर लिखी तिथि अद्यतन करेंगे।

### हमसे संपर्क करें

गोपनीयता से जुड़े किसी भी प्रश्न या अनुरोध के लिए grievance@vanshavali.app पर लिखें।

यदि आप हमारे द्वारा किए गए शिकायत निवारण से संतुष्ट न हों, तो आप भारत के डेटा संरक्षण बोर्ड से शिकायत कर सकते हैं।

## 10. Sign-off

| Text | Version | Approved / changes | Name and date |
|---|---|---|---|
| Consent notice, English | 2026-12-v1 |  |  |
| Consent notice, Hindi | 2026-12-v1 |  |  |
| Optional permissions | 2026-12-v1 |  |  |
| Family statement | 2026-12-v2 |  |  |
| Guardian's statement | 2026-12-v1 |  |  |
| Privacy Policy, English and Hindi | 26 December 2026 |  |  |
