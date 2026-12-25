// The 14 trigger patterns. hear = phrases in the question; ev = usual events; say = the spoken answer.
window.PATTERNS = [
{k:'stamp',n:'Stamp the same record',ev:'bi bu',hear:['set the field to','default value','copy billing to shipping','when created with origin'],
 say:'The change is on the record being saved, so I use a before trigger and assign the field on Trigger.new. No SOQL and no DML.',
 trap:'Writing update Trigger.new, or doing it in an after trigger where the records are read-only.',
 code:`for (Case c : newList) {
    if (c.Origin == 'Email') c.Priority = 'Medium';
}`},
{k:'guard',n:'Validate and block',ev:'bi bu',hear:['prevent','do not allow','restrict','only managers can','should not be able to'],
 say:'I compare old and new values so only the transition is checked, then call addError on the record or field.',
 trap:'Checking only the current value. Then a record already in that state can never be edited again.',
 code:`for (Opportunity o : newList) {
    Opportunity prev = oldMap.get(o.Id);
    if (o.StageName == 'Closed Won' && prev.StageName != 'Closed Won') {
        o.addError('Reason the user can act on');
    }
}`},
{k:'lookup',n:'Copy down from a parent',ev:'bi bu',hear:['auto-populate from Account','get the value from the parent','based on the related'],
 say:'Parent fields are not in Trigger.new. I collect parent Ids, run one query into a Map, then stamp the child in a before trigger.',
 trap:'Writing opp.Account.Industry inside the trigger. It is always null because relationships are not loaded.',
 code:`Set<Id> accIds = new Set<Id>();
for (Opportunity o : newList) if (o.AccountId != null) accIds.add(o.AccountId);
Map<Id, Account> accs = new Map<Id, Account>(
    [SELECT Id, Industry FROM Account WHERE Id IN :accIds]);
for (Opportunity o : newList) {
    if (accs.containsKey(o.AccountId)) o.Industry__c = accs.get(o.AccountId).Industry;
}`},
{k:'spawn',n:'Create related records',ev:'ai au',hear:['automatically create','when X is created, create Y','generate records','clone'],
 say:'The child needs the parent Id, so it must be an after trigger. I build a list in the loop and insert once.',
 trap:'On update, forgetting the transition check. Every later edit then creates another child.',
 code:`List<Contact> kids = new List<Contact>();
for (Account a : newList) kids.add(new Contact(LastName = a.Name, AccountId = a.Id));
insert kids;`},
{k:'push',n:'Push a change down to children',ev:'au',hear:['when Account changes, update all Contacts','sync to related','cascade the change'],
 say:'After update on the parent. I keep only parents whose field really changed, query their children once, and update once.',
 trap:'No change check, so every parent edit rewrites thousands of children.',
 code:`Set<Id> changed = new Set<Id>();
for (Account a : newList) if (a.Phone != oldMap.get(a.Id).Phone) changed.add(a.Id);
if (changed.isEmpty()) return;
List<Contact> kids = [SELECT Id, AccountId FROM Contact WHERE AccountId IN :changed];
for (Contact c : kids) c.Phone = newMap.get(c.AccountId).Phone;
update kids;`},
{k:'rollup',n:'Roll up to the parent',ev:'ai au ad un',hear:['count of','total amount on Account','maximum','minimum','average','keep updated'],
 say:'All four after events. I collect parent Ids from both new and old, run one aggregate query, start every parent at zero, and update once.',
 trap:'Missing the old parent on a move, and missing the parent whose last child was deleted, because GROUP BY returns no row for it.',
 code:`Set<Id> ids = new Set<Id>();
if (newList != null) for (Contact c : newList) ids.add(c.AccountId);
if (oldList != null) for (Contact c : oldList) ids.add(c.AccountId);
ids.remove(null);
Map<Id, Account> upd = new Map<Id, Account>();
for (Id i : ids) upd.put(i, new Account(Id = i, Contact_Count__c = 0));
for (AggregateResult ar : [SELECT AccountId pid, COUNT(Id) cnt FROM Contact
                           WHERE AccountId IN :ids GROUP BY AccountId]) {
    upd.get((Id) ar.get('pid')).Contact_Count__c = (Integer) ar.get('cnt');
}
update upd.values();`},
{k:'touch',n:'Child event updates the parent',ev:'ai au',hear:['when Opportunity is won, set Account','mark the parent as','last activity date'],
 say:'After trigger on the child. I use a Map keyed by parent Id so each parent appears once, then update the values.',
 trap:'Adding parents to a List. Two children of one parent give "Duplicate id in list".',
 code:`Map<Id, Account> upd = new Map<Id, Account>();
for (Opportunity o : newList) {
    if (o.IsWon && o.AccountId != null) {
        upd.put(o.AccountId, new Account(Id = o.AccountId, Type = 'Customer'));
    }
}
update upd.values();`},
{k:'dupe',n:'Prevent duplicates',ev:'bi bu',hear:['duplicate','unique','only one per','already exists'],
 say:'Two checks: inside the batch with a Map of normalised keys, and against the database with one query. On update I skip the record itself.',
 trap:'Checking only the database. Two duplicates in the same file both get in.',
 code:`Map<String, Contact> byKey = new Map<String, Contact>();
for (Contact c : newList) {
    if (String.isBlank(c.Email)) continue;
    String key = c.Email.toLowerCase();
    if (byKey.containsKey(key)) c.Email.addError('Duplicate in this batch');
    else byKey.put(key, c);
}
for (Contact ex : [SELECT Id, Email FROM Contact WHERE Email IN :byKey.keySet()]) {
    Contact c = byKey.get(ex.Email.toLowerCase());
    if (c != null && c.Id != ex.Id) c.Email.addError('Already exists');
}`},
{k:'del',n:'Guard or clean up a delete',ev:'bd ad un',hear:['prevent deletion','before deleting','archive','restore','when the last child is deleted'],
 say:'Blocking and lookup clean-up go in before delete, using Trigger.old. Recounts and logs go in after delete.',
 trap:'Using Trigger.new. It is null in delete triggers.',
 code:`for (AggregateResult ar : [SELECT AccountId pid, COUNT(Id) cnt FROM Opportunity
                           WHERE AccountId IN :oldMap.keySet() GROUP BY AccountId]) {
    oldMap.get((Id) ar.get('pid')).addError('Has ' + ar.get('cnt') + ' Opportunities');
}`},
{k:'sibling',n:'React when all siblings are done',ev:'au',hear:['when all tasks are completed','if every child is closed','the others should be'],
 say:'Start with the parents of the changed children, then remove every parent that still has an open child. What is left is complete.',
 trap:'Looking only at Trigger.new. The unfinished sibling is usually not in the batch.',
 code:`Set<Id> done = new Set<Id>();
for (Task t : newList) if (t.IsClosed && t.WhatId != null) done.add(t.WhatId);
for (AggregateResult ar : [SELECT WhatId pid FROM Task
                           WHERE WhatId IN :done AND IsClosed = false GROUP BY WhatId]) {
    done.remove((Id) ar.get('pid'));
}`},
{k:'async',n:'Hand off work after commit',ev:'ai au',hear:['call an external system','REST API','send email','heavy processing','CPU timeout'],
 say:'Synchronous callouts are not allowed in triggers. I collect Ids and enqueue one Queueable, which runs only if the transaction commits.',
 trap:'Enqueuing a job per record inside the loop, or passing whole sObjects that are stale when the job runs.',
 code:`Set<Id> won = new Set<Id>();
for (Opportunity o : newList) if (o.IsWon && !oldMap.get(o.Id).IsWon) won.add(o.Id);
if (!won.isEmpty()) System.enqueueJob(new SyncJob(won));`},
{k:'access',n:'Sharing, users and setup objects',ev:'ai au',hear:['share the record with','add user to a public group','when a user is deactivated','MIXED_DML'],
 say:'I insert Share or GroupMember rows after insert. If a setup object and a business object change together, one of them goes async.',
 trap:'Updating Account from a User trigger directly. That gives MIXED_DML_OPERATION.',
 code:`List<Job__Share> shares = new List<Job__Share>();
for (Job__c j : newList) {
    shares.add(new Job__Share(ParentId = j.Id, UserOrGroupId = j.Hiring_Manager__c,
        AccessLevel = 'Edit', RowCause = Schema.Job__Share.RowCause.Manual));
}
Database.insert(shares, false);`},
{k:'sync',n:'Two-way sync and recursion',ev:'au',hear:['recursion','both ways','infinite loop','keep in sync','maximum trigger depth'],
 say:'I make the logic idempotent: update the other side only when its value differs. The second pass finds nothing to do and stops.',
 trap:'A static Boolean. It skips records 201 onwards in the same transaction.',
 code:`List<Account> upd = new List<Account>();
for (Account a : [SELECT Id, Phone FROM Account WHERE Id IN :phoneByAcc.keySet()]) {
    if (a.Phone != phoneByAcc.get(a.Id)) {   // the check that ends the loop
        a.Phone = phoneByAcc.get(a.Id);
        upd.add(a);
    }
}
if (!upd.isEmpty()) update upd;`},
{k:'event',n:'Platform events and change events',ev:'ai',hear:['platform event','subscribe','change data capture','near real time'],
 say:'Event triggers support only after insert. I process in bulk, stay idempotent because events can be redelivered, and set a resume checkpoint.',
 trap:'Forgetting that they run as the Automated Process user, in batches of up to 2,000.',
 code:`for (Order_Event__e ev : newList) {
    // build records
    EventBus.TriggerContext.currentContext().setResumeCheckpoint(ev.ReplayId);
}`}
];
