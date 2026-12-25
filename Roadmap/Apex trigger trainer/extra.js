// Bug hunts: x = broken code, a = what is wrong, fix = the change
window.BUGS = [
{q:'Works for one record. Fails when 200 are loaded.',x:`trigger ContactTrigger on Contact (before insert) {
    for (Contact c : Trigger.new) {
        Account a = [SELECT Phone FROM Account WHERE Id = :c.AccountId];
        c.Phone = a.Phone;
    }
}`,a:'SOQL in the loop fails at the 101st record. A Contact without an Account throws "List has no rows for assignment".',fix:'Collect Ids, one query into a Map, then use ?. for the missing parent.'},
{q:'Fails with "Duplicate id in list".',x:`List<Account> accs = new List<Account>();
for (Opportunity o : Trigger.new) {
    accs.add(new Account(Id = o.AccountId, Rating = 'Hot'));
}
update accs;`,a:'Two Opportunities in the batch share one Account, so the list holds the same Id twice.',fix:'Use Map<Id, Account>, put by AccountId, and update map.values().'},
{q:'500 Leads are inserted by Apex. Only 200 are processed.',x:`if (Guard.hasRun) return;
Guard.hasRun = true;
LeadHandler.process(Trigger.new);`,a:'500 rows arrive as chunks of 200, 200 and 100 in one transaction. The static flag stays true after the first chunk.',fix:'Use a static Set<Id> of handled records, or better, a field change check.'},
{q:'Throws an error on every save.',x:`trigger AccountTrigger on Account (after update) {
    for (Account a : Trigger.new) a.Description = 'Updated';
}`,a:'"Record is read-only": Trigger.new cannot be changed in an after trigger.',fix:'Move it to before update. No DML is needed.'},
{q:'Fails on insert, works on update.',x:`trigger OppTrigger on Opportunity (before insert, before update) {
    for (Opportunity o : Trigger.new) {
        if (o.StageName != Trigger.oldMap.get(o.Id).StageName) o.Stage_Date__c = Date.today();
    }
}`,a:'Trigger.oldMap is null on insert, so this is a NullPointerException.',fix:'Use Trigger.oldMap?.get(o.Id)?.StageName, or check Trigger.isInsert first.'},
{q:'The last Contact is deleted, but the Account still shows a count of 1.',x:`for (AggregateResult ar : [SELECT AccountId pid, COUNT(Id) cnt FROM Contact
                           WHERE AccountId IN :accIds GROUP BY AccountId]) {
    accs.add(new Account(Id = (Id) ar.get('pid'), Contact_Count__c = (Integer) ar.get('cnt')));
}
update accs;`,a:'GROUP BY returns no row for a parent with no children, so that Account is never updated.',fix:'Put every parent in a Map with 0 first, then overwrite from the results.'},
{q:'The field is always blank. There is no error.',x:`for (Opportunity o : Trigger.new) {
    o.Industry__c = o.Account.Industry;
}`,a:'Trigger.new holds only fields of the record. The Account relationship is not loaded, so it is null.',fix:'Query Accounts by Id into a Map.'},
{q:'Users cannot fix a typo in an old Closed Won deal.',x:`for (Opportunity o : Trigger.new) {
    if (o.StageName == 'Closed Won' && o.Amount == null) o.addError('Amount is required');
}`,a:'It checks the state, not the transition, so old records fail on every edit.',fix:'Also require that the old StageName was not Closed Won.'},
{q:'What happens here?',x:`trigger AccountTrigger on Account (before update) {
    update Trigger.new;
}`,a:'A runtime error. Trigger.new cannot be used in DML, and a record cannot be updated inside its own before update.',fix:'Assign the fields. The platform saves the record for you.'},
{q:'A Case trigger calls a REST service directly.',x:`trigger CaseTrigger on Case (after insert) {
    HttpResponse r = new Http().send(buildRequest(Trigger.new));
}`,a:'CalloutException: "Callout from triggers are currently not supported."',fix:'Enqueue a Queueable that implements Database.AllowsCallouts.'},
{q:'A Contact is moved from Account A to Account B. A keeps the old count.',x:`Set<Id> accIds = new Set<Id>();
for (Contact c : Trigger.isDelete ? Trigger.old : Trigger.new) accIds.add(c.AccountId);
recount(accIds);`,a:'On update only the new parent is collected.',fix:'Add AccountId from both Trigger.new and Trigger.old.'},
{q:'One bad row in a list of 200. How many records save?',x:`for (Account a : Trigger.new) {
    if (a.Name == 'Bad') throw new HandlerException('No');
}`,a:'None. An unhandled exception fails the whole chunk.',fix:'Use a.addError(). With allOrNone = false, the other 199 save. With a plain insert statement, all still fail.'}
];

window.THEORY = [
['Basics',[
['What is a trigger, and which events exist?','Apex that runs when records are saved or deleted. There are seven: before and after for insert, update and delete, plus after undelete.'],
['Before or after: how do you decide?','Changing or validating the same record: before. Needing the record Id, or touching other records: after.'],
['Trigger.new vs Trigger.newMap?','A List against a Map keyed by Id. newMap does not exist in before insert, because there are no Ids yet.'],
['Where is Trigger.old available?','Update and delete only. It is always read-only.'],
['What does Trigger.new contain in a delete trigger?','It is null. Use Trigger.old.'],
['Why does undelete have no before event?','The record already exists in the Recycle Bin and is just restored, so there is nothing to change before saving.'],
['What does Trigger.isExecuting tell you?','That the current code was started by a trigger, and not by a batch, a controller or anonymous Apex.'],
['What is Trigger.size?','The number of records in this chunk, so at most 200 for normal objects. It is not the total of the DML.'],
['Which events fire on upsert?','Insert events for new records and update events for existing ones. There is no upsert event.'],
['Which events fire on merge?','Delete events for the losing records, then update events for the winner. Losers have MasterRecordId set in after delete.'],
['Can you use addError in an after trigger?','Yes. The record is saved but not committed, so addError still rolls it back.'],
['Can a trigger call a batch class?','Yes, with Database.executeBatch. Guard it, because only 5 batch jobs can be queued or active at once (100 more can wait in the flex queue).']
]],
['Order of execution',[
['Give the order in one breath.','Load, system validation, before-save flows, before triggers, validation rules, duplicate rules, save, after triggers, assignment and auto-response rules, workflow, escalation, processes, after-save flows, entitlements, roll-ups, sharing, commit, then emails and async jobs.'],
['Validation rule or before trigger: which is first?','Before triggers. So validation rules check the values that your trigger set.'],
['A before-save flow and a before trigger set the same field. Who wins?','The trigger, because it runs later. The real answer is to let only one of them own the field.'],
['What happens after a workflow field update?','Before and after update triggers run once more. Custom validation rules, flows and duplicate rules do not run again. Trigger.old still has the values from before the original save.'],
['Two triggers exist on one object. Which runs first?','It is not guaranteed. Use one trigger and a handler that calls the logic in order.'],
['When does a Queueable from a trigger start?','After commit. If the transaction rolls back, it never runs.'],
['Do Account triggers run when a roll-up summary changes?','Yes. The parent goes through its own save, including its triggers.']
]],
['Limits and bulk',[
['1,000 records are inserted by Apex. How many times does the trigger run?','5 times, in chunks of 200. All five share one set of governor limits and the same static variables.'],
['And 10,000 records through Bulk API?','50 chunks of 200. Each chunk is a separate transaction, so limits and static variables start fresh.'],
['Name the limits that matter in a trigger.','100 SOQL queries, 50,000 rows, 150 DML statements, 10,000 DML rows, 10 seconds CPU, 6 MB heap. In async: 200 SOQL, 60 seconds CPU, 12 MB heap.'],
['How do you fix "Too many SOQL queries: 101"?','Find the query in a loop, often hidden in a helper. Collect Ids, query once, use a Map. Then check for recursion and for flows that also run.'],
['How do you fix a CPU timeout?','Replace nested loops with Maps, exit early when no relevant field changed, remove overlapping automation, and move heavy work to async.'],
['How do you fix UNABLE_TO_LOCK_ROW?','Sort loads by parent, reduce parallel jobs, make roll-ups async, retry. It comes from many children sharing one parent.'],
['Can you catch a governor limit exception?','No. LimitException cannot be caught. Check the Limits class before you get there.'],
['What is the maximum trigger depth?','16 levels of triggers firing triggers.']
]],
['Recursion and design',[
['Why is a static Boolean guard wrong?','It lives for the whole transaction. The second chunk of 200 and any valid later update are skipped without an error.'],
['What do you use instead?','First, a field change check. Second, an idempotent design that recalculates. Third, a static Set of Ids for each operation.'],
['How do you switch off a trigger for a data load without a deployment?','Check a custom permission or a hierarchy custom setting at the start of the handler, and give it to the migration user. Afterwards, recalculate the roll-ups you skipped.'],
['Why one trigger per object?','Guaranteed order, one place for bypass and recursion control, and code you can test without DML.'],
['Trigger or record-triggered flow?','Flow for simple same-record updates and simple child creation. Apex for Maps and aggregation, high volume, complex errors and reuse. Do not split one field between both.'],
['Do triggers respect sharing and field-level security?','Triggers run in system mode. A handler declared with sharing applies record sharing. For field and object permissions, use USER_MODE or stripInaccessible.'],
['A roll-up differs when a rep saves and when an admin saves. Why?','The handler is with sharing, so the rep’s query misses records they cannot see. Roll-up classes should be without sharing.'],
['Which operations do not fire triggers?','Cascade deletes of children, children moved by a merge, some mass actions such as mass address updates, and picklist replacement.'],
['Do triggers fire on lead conversion?','Yes, for Account, Contact and Opportunity. The before triggers need validation and triggers for lead conversion to be turned on.']
]],
['Testing',[
['What must a trigger test cover?','One record, 201 or more records, the negative case with addError, update with no relevant change, move to another parent, delete, undelete.'],
['Why 201 records?','It creates a second chunk. That is how you catch static Boolean bugs.'],
['How do you test addError?','Database.insert(record, false), then assert that isSuccess() is false and check getErrors()[0].getMessage().'],
['How do you test the Queueable that a trigger starts?','Put the DML between Test.startTest() and Test.stopTest(). stopTest runs the job. Use Test.setMock for callouts.'],
['What coverage is required?','75% for the org, and every trigger needs at least some coverage. Interviewers want to hear about assertions, not the number.']
]]
];

window.FRAMEWORK = `// 1. One trigger per object. No logic.
trigger ContactTrigger on Contact (before insert, before update, before delete,
                                   after insert, after update, after delete, after undelete) {
    new ContactTriggerHandler().run();
}

// 2. Base class: routing and bypass in one place.
public abstract class TriggerHandler {
    public void run() {
        if (FeatureManagement.checkPermission('Bypass_Triggers')) return;
        switch on Trigger.operationType {
            when BEFORE_INSERT  { beforeInsert(); }
            when BEFORE_UPDATE  { beforeUpdate(); }
            when BEFORE_DELETE  { beforeDelete(); }
            when AFTER_INSERT   { afterInsert(); }
            when AFTER_UPDATE   { afterUpdate(); }
            when AFTER_DELETE   { afterDelete(); }
            when AFTER_UNDELETE { afterUndelete(); }
        }
    }
    protected virtual void beforeInsert() {}
    protected virtual void beforeUpdate() {}
    protected virtual void beforeDelete() {}
    protected virtual void afterInsert() {}
    protected virtual void afterUpdate() {}
    protected virtual void afterDelete() {}
    protected virtual void afterUndelete() {}
}

// 3. Handler: only decides what runs, and in which order.
public without sharing class ContactTriggerHandler extends TriggerHandler {
    private List<Contact> newList = (List<Contact>) Trigger.new;
    private List<Contact> oldList = (List<Contact>) Trigger.old;
    private Map<Id, Contact> oldMap = (Map<Id, Contact>) Trigger.oldMap;

    protected override void beforeInsert()  { ContactService.blockDuplicates(newList, null); }
    protected override void beforeUpdate()  { ContactService.blockDuplicates(newList, oldMap); }
    protected override void afterInsert()   { ContactService.countContacts(newList, null); }
    protected override void afterUpdate()   { ContactService.countContacts(newList, oldList); }
    protected override void afterDelete()   { ContactService.countContacts(null, oldList); }
    protected override void afterUndelete() { ContactService.countContacts(newList, null); }
}`;

window.TESTCLASS = `@IsTest
private class ContactTriggerTest {
    @TestSetup
    static void setup() {
        insert new List<Account>{ new Account(Name = 'A'), new Account(Name = 'B') };
    }
    private static Decimal countOf(String name) {
        return [SELECT Contact_Count__c FROM Account WHERE Name = :name].Contact_Count__c;
    }
    private static List<Contact> make(Integer n, Id accId) {
        List<Contact> cons = new List<Contact>();
        for (Integer i = 0; i < n; i++) {
            cons.add(new Contact(LastName = 'T' + i, AccountId = accId, Email = 't' + i + '@example.com'));
        }
        return cons;
    }

    @IsTest static void countsMoreThanOneChunk() {
        Id a = [SELECT Id FROM Account WHERE Name = 'A'].Id;
        Test.startTest();
        insert make(201, a);
        Test.stopTest();
        Assert.areEqual(201, countOf('A'));
    }
    @IsTest static void moveUpdatesBothParents() {
        Id a = [SELECT Id FROM Account WHERE Name = 'A'].Id;
        Id b = [SELECT Id FROM Account WHERE Name = 'B'].Id;
        List<Contact> cons = make(2, a);
        insert cons;
        cons[0].AccountId = b;
        update cons[0];
        Assert.areEqual(1, countOf('A'));
        Assert.areEqual(1, countOf('B'));
    }
    @IsTest static void deleteToZeroThenUndelete() {
        Id a = [SELECT Id FROM Account WHERE Name = 'A'].Id;
        List<Contact> cons = make(1, a);
        insert cons;
        delete cons;
        Assert.areEqual(0, countOf('A'));
        undelete cons;
        Assert.areEqual(1, countOf('A'));
    }
    @IsTest static void duplicateEmailIsBlocked() {
        Id a = [SELECT Id FROM Account WHERE Name = 'A'].Id;
        insert make(1, a);
        Database.SaveResult r = Database.insert(make(1, a)[0], false);
        Assert.isFalse(r.isSuccess());
        Assert.isTrue(r.getErrors()[0].getMessage().contains('email'));
    }
}`;

// Shared by page and by the note export
window.EV = {bi:'before insert',bu:'before update',bd:'before delete',ai:'after insert',au:'after update',ad:'after delete',un:'after undelete'};
window.fullCode = s => {
  if (s.full) return s.x;
  const H = s.o.replace(/__[ce]$/,'').replace(/_/g,'');
  return `trigger ${H}Trigger on ${s.o} (${s.e.split(' ').map(e=>window.EV[e]).join(', ')}) {\n    ${H}Handler.${s.c};\n}\n\npublic without sharing class ${H}Handler {\n${s.x.split('\n').map(l=>l&&'    '+l).join('\n')}\n}`;
};
