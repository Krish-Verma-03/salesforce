window.SCENARIOS.push(
{p:'push',o:'Account',e:'au',l:1,q:'When an Account’s Phone changes, update the Phone on all its Contacts.',
 c:'pushPhone(Trigger.newMap, Trigger.oldMap)',s:['Other records change, so after update','Keep only Accounts whose Phone changed','One query for Contacts, set, one update'],
 x:`public static void pushPhone(Map<Id, Account> newMap, Map<Id, Account> oldMap) {
    Set<Id> changed = new Set<Id>();
    for (Account a : newMap.values()) {
        if (a.Phone != oldMap.get(a.Id).Phone) changed.add(a.Id);
    }
    if (changed.isEmpty()) return;
    List<Contact> cons = [SELECT Id, AccountId FROM Contact WHERE AccountId IN :changed];
    for (Contact c : cons) c.Phone = newMap.get(c.AccountId).Phone;
    update cons;
}`,f:'"An Account has 15,000 Contacts?" That breaks the 10,000 DML row limit. Use Batch Apex started from the trigger. Variant: append the new Industry to each Contact’s Description.'},
{p:'push',o:'Account',e:'au',l:2,q:'When the Billing City changes, update Contacts, but only those who still had the old city.',
 c:'pushCity(Trigger.newMap, Trigger.oldMap)',s:['After update, change check','Query children with their current value','Update only where child value equals the OLD parent value'],
 x:`public static void pushCity(Map<Id, Account> newMap, Map<Id, Account> oldMap) {
    Set<Id> changed = new Set<Id>();
    for (Account a : newMap.values()) {
        if (a.BillingCity != oldMap.get(a.Id).BillingCity) changed.add(a.Id);
    }
    if (changed.isEmpty()) return;
    List<Contact> upd = new List<Contact>();
    for (Contact c : [SELECT Id, AccountId, MailingCity FROM Contact WHERE AccountId IN :changed]) {
        if (c.MailingCity == oldMap.get(c.AccountId).BillingCity) {
            c.MailingCity = newMap.get(c.AccountId).BillingCity;
            upd.add(c);
        }
    }
    update upd;
}`,f:'This protects Contacts who were given a different address on purpose. Offering it unprompted shows real project experience.'},
{p:'push',o:'Account',e:'au',l:2,q:'When the Account owner changes, move its Contacts and open Opportunities to the new owner.',
 c:'pushOwner(Trigger.newMap, Trigger.oldMap)',s:['After update, OwnerId changed','Two child queries, one per object','Two updates, both outside loops'],
 x:`public static void pushOwner(Map<Id, Account> newMap, Map<Id, Account> oldMap) {
    Set<Id> changed = new Set<Id>();
    for (Account a : newMap.values()) {
        if (a.OwnerId != oldMap.get(a.Id).OwnerId) changed.add(a.Id);
    }
    if (changed.isEmpty()) return;
    List<Contact> cons = [SELECT Id, AccountId FROM Contact WHERE AccountId IN :changed];
    for (Contact c : cons) c.OwnerId = newMap.get(c.AccountId).OwnerId;
    List<Opportunity> opps = [SELECT Id, AccountId FROM Opportunity
                              WHERE AccountId IN :changed AND IsClosed = false];
    for (Opportunity o : opps) o.OwnerId = newMap.get(o.AccountId).OwnerId;
    update cons;
    update opps;
}`,f:'Changing owners removes manual shares and starts sharing recalculation. For large Accounts, run it async.'},
{p:'push',o:'Account',e:'au',l:2,w:'Accenture',q:'When a checkbox is ticked on the Account, close all open Opportunities with probability of 70% or more as Closed Won.',
 c:'closeLikely(Trigger.new, Trigger.oldMap)',s:['After update, checkbox moved to true','Filter in SOQL: Probability >= 70 AND IsClosed = false','Set stage and Close Date, one update'],
 x:`public static void closeLikely(List<Account> newList, Map<Id, Account> oldMap) {
    Set<Id> ticked = new Set<Id>();
    for (Account a : newList) {
        if (a.Close_Deals__c && !oldMap.get(a.Id).Close_Deals__c) ticked.add(a.Id);
    }
    if (ticked.isEmpty()) return;
    List<Opportunity> opps = [SELECT Id FROM Opportunity
        WHERE AccountId IN :ticked AND Probability >= 70 AND IsClosed = false];
    for (Opportunity o : opps) {
        o.StageName = 'Closed Won';
        o.CloseDate = Date.today();
    }
    update opps;
}`,f:'The check is IsClosed = false. A Closed Won deal has probability 100, so without it you would rewrite old deals. Variant: close as Lost when older than 30 days.'},
{p:'push',o:'Account',e:'au',l:3,q:'You update 500 Contacts from an Account trigger and one fails a validation rule. Save the rest, and show the error on the right Account.',
 c:'pushSafely(Trigger.newMap, Trigger.oldMap)',s:['Database.update with allOrNone false','Results come back in the same order as the input list','Map the failed index to its Contact, then to its Account, and addError'],
 x:`public static void pushSafely(Map<Id, Account> newMap, Map<Id, Account> oldMap) {
    Set<Id> changed = new Set<Id>();
    for (Account a : newMap.values()) {
        if (a.Phone != oldMap.get(a.Id).Phone) changed.add(a.Id);
    }
    if (changed.isEmpty()) return;
    List<Contact> cons = [SELECT Id, AccountId FROM Contact WHERE AccountId IN :changed];
    for (Contact c : cons) c.Phone = newMap.get(c.AccountId).Phone;
    List<Database.SaveResult> results = Database.update(cons, false);
    for (Integer i = 0; i < results.size(); i++) {
        if (!results[i].isSuccess()) {
            newMap.get(cons[i].AccountId)
                .addError('Contact not updated: ' + results[i].getErrors()[0].getMessage());
        }
    }
}`,f:'addError also stops that Account from saving. If the Account should save anyway, write the failure to a log object instead.'},

{p:'rollup',o:'Contact',e:'ai au ad un',l:1,w:'Deloitte',q:'Keep a count of Contacts on the Account.',
 c:'countContacts(Trigger.new, Trigger.old)',s:['Roll-up on a lookup: after insert, update, delete, undelete','Parent Ids from new AND old','Start each parent at 0, aggregate, one update'],
 x:`public static void countContacts(List<Contact> newList, List<Contact> oldList) {
    Set<Id> accIds = new Set<Id>();
    if (newList != null) for (Contact c : newList) accIds.add(c.AccountId);
    if (oldList != null) for (Contact c : oldList) accIds.add(c.AccountId);
    accIds.remove(null);
    if (accIds.isEmpty()) return;
    Map<Id, Account> upd = new Map<Id, Account>();
    for (Id i : accIds) upd.put(i, new Account(Id = i, Contact_Count__c = 0));
    for (AggregateResult ar : [SELECT AccountId pid, COUNT(Id) cnt FROM Contact
                               WHERE AccountId IN :accIds GROUP BY AccountId]) {
        upd.get((Id) ar.get('pid')).Contact_Count__c = (Integer) ar.get('cnt');
    }
    update upd.values();
}`,f:'This is the most asked trigger question. Learn it by heart. Passing Trigger.new and Trigger.old covers all four events, because the missing one is simply null.'},
{p:'rollup',o:'Opportunity',e:'ai au ad un',l:1,q:'Show the total Amount of won Opportunities on the Account.',
 c:'sumWon(Trigger.new, Trigger.old)',s:['Same four events, both parents','SUM(Amount) with IsWon = true','Recalculate, never add or subtract'],
 x:`public static void sumWon(List<Opportunity> newList, List<Opportunity> oldList) {
    Set<Id> accIds = new Set<Id>();
    if (newList != null) for (Opportunity o : newList) accIds.add(o.AccountId);
    if (oldList != null) for (Opportunity o : oldList) accIds.add(o.AccountId);
    accIds.remove(null);
    if (accIds.isEmpty()) return;
    Map<Id, Account> upd = new Map<Id, Account>();
    for (Id i : accIds) upd.put(i, new Account(Id = i, Total_Won__c = 0));
    for (AggregateResult ar : [SELECT AccountId pid, SUM(Amount) amt FROM Opportunity
                               WHERE AccountId IN :accIds AND IsWon = true GROUP BY AccountId]) {
        upd.get((Id) ar.get('pid')).Total_Won__c = (Decimal) ar.get('amt') ?? 0;
    }
    update upd.values();
}`,f:'Account to Opportunity supports a native roll-up summary field, so first ask why a trigger is needed. Good reasons: multi-currency rules, more than the field limit, complex filters.'},
{p:'rollup',o:'Employee__c',e:'ai au ad un',l:2,w:'Amazon',q:'Keep the highest and lowest salary of all Employees on the parent Firm.',
 c:'minMaxSalary(Trigger.new, Trigger.old)',s:['Same roll-up shell','MAX and MIN in one aggregate query','Start at null, because "no employees" has no salary'],
 x:`public static void minMaxSalary(List<Employee__c> newList, List<Employee__c> oldList) {
    Set<Id> firmIds = new Set<Id>();
    if (newList != null) for (Employee__c e : newList) firmIds.add(e.Firm__c);
    if (oldList != null) for (Employee__c e : oldList) firmIds.add(e.Firm__c);
    firmIds.remove(null);
    if (firmIds.isEmpty()) return;
    Map<Id, Firm__c> upd = new Map<Id, Firm__c>();
    for (Id i : firmIds) {
        upd.put(i, new Firm__c(Id = i, Max_Salary__c = null, Min_Salary__c = null));
    }
    for (AggregateResult ar : [SELECT Firm__c pid, MAX(Salary__c) hi, MIN(Salary__c) lo
                               FROM Employee__c WHERE Firm__c IN :firmIds GROUP BY Firm__c]) {
        Firm__c f = upd.get((Id) ar.get('pid'));
        f.Max_Salary__c = (Decimal) ar.get('hi');
        f.Min_Salary__c = (Decimal) ar.get('lo');
    }
    update upd.values();
}`,f:'firmIds.remove(null) is what they check: an Employee with no Firm must not break the trigger. The same code gives earliest and latest CloseDate, or the first Asset expiry.'},
{p:'rollup',o:'Opportunity',e:'ai au ad un',l:2,w:'TCS',q:'Show the NAME of the largest Opportunity on the Account.',
 c:'largestName(Trigger.new, Trigger.old)',s:['MAX gives the amount, not the name','So use a child subquery: ORDER BY Amount DESC LIMIT 1','Loop over Accounts, blank when there is none'],
 x:`public static void largestName(List<Opportunity> newList, List<Opportunity> oldList) {
    Set<Id> accIds = new Set<Id>();
    if (newList != null) for (Opportunity o : newList) accIds.add(o.AccountId);
    if (oldList != null) for (Opportunity o : oldList) accIds.add(o.AccountId);
    accIds.remove(null);
    List<Account> upd = new List<Account>();
    for (Account a : [SELECT Id, (SELECT Name FROM Opportunities WHERE Amount != null
                                  ORDER BY Amount DESC LIMIT 1)
                      FROM Account WHERE Id IN :accIds]) {
        upd.add(new Account(Id = a.Id,
            Largest_Deal__c = a.Opportunities.isEmpty() ? null : a.Opportunities[0].Name));
    }
    update upd;
}`,f:'Ask back: "Should lost deals count?" That question is what TCS is listening for. LIMIT 1 in a subquery applies per parent, which makes this pattern strong for "latest child" too.'},
{p:'rollup',o:'OpportunityLineItem',e:'ai au ad',l:3,full:1,w:'Cognizant, PwC',q:'Show the total quantity of products sold to an Account, across all its Opportunities.',
 s:['Grandchild to grandparent: line item to Opportunity to Account','Get AccountIds through the Opportunity','Aggregate GROUP BY Opportunity.AccountId','Second trigger: Opportunity moved, deleted or restored'],
 x:`trigger OpportunityLineItemTrigger on OpportunityLineItem (after insert, after update, after delete) {
    Set<Id> oppIds = new Set<Id>();
    for (OpportunityLineItem li : Trigger.isDelete ? Trigger.old : Trigger.new) {
        oppIds.add(li.OpportunityId);
    }
    Set<Id> accIds = new Set<Id>();
    for (Opportunity o : [SELECT AccountId FROM Opportunity WHERE Id IN :oppIds]) {
        accIds.add(o.AccountId);
    }
    ProductCount.recalc(accIds);
}

trigger OpportunityTrigger on Opportunity (after update, after delete, after undelete) {
    Set<Id> accIds = new Set<Id>();
    if (Trigger.isUpdate) {
        for (Opportunity o : Trigger.new) {
            Id was = Trigger.oldMap.get(o.Id).AccountId;
            if (o.AccountId != was) { accIds.add(o.AccountId); accIds.add(was); }
        }
    } else {
        for (Opportunity o : Trigger.isDelete ? Trigger.old : Trigger.new) accIds.add(o.AccountId);
    }
    ProductCount.recalc(accIds);
}

public without sharing class ProductCount {
    public static void recalc(Set<Id> accIds) {
        accIds.remove(null);
        if (accIds.isEmpty()) return;
        Map<Id, Account> upd = new Map<Id, Account>();
        for (Id i : accIds) upd.put(i, new Account(Id = i, Total_Quantity__c = 0));
        for (AggregateResult ar : [SELECT Opportunity.AccountId pid, SUM(Quantity) qty
                                   FROM OpportunityLineItem
                                   WHERE Opportunity.AccountId IN :accIds
                                   GROUP BY Opportunity.AccountId]) {
            upd.get((Id) ar.get('pid')).Total_Quantity__c = (Decimal) ar.get('qty');
        }
        update upd.values();
    }
}`,f:'Moving the Opportunity to another Account does not touch any line item, so the first trigger never runs. That gap is the real question.'},
{p:'rollup',o:'Case',e:'ai au ad un',l:2,w:'Infosys',q:'Set the Account Rating from its number of closed Cases: none is Cold, up to 5 is Warm, more is Hot.',
 c:'rateByCases(Trigger.new, Trigger.old)',s:['Roll-up shell, count of closed Cases','Seed a count Map with zeros first','Turn the count into a Rating, one update'],
 x:`public static void rateByCases(List<Case> newList, List<Case> oldList) {
    Map<Id, Integer> closed = new Map<Id, Integer>();
    if (newList != null) for (Case c : newList) closed.put(c.AccountId, 0);
    if (oldList != null) for (Case c : oldList) closed.put(c.AccountId, 0);
    closed.remove(null);
    if (closed.isEmpty()) return;
    for (AggregateResult ar : [SELECT AccountId pid, COUNT(Id) cnt FROM Case
                               WHERE AccountId IN :closed.keySet() AND IsClosed = true
                               GROUP BY AccountId]) {
        closed.put((Id) ar.get('pid'), (Integer) ar.get('cnt'));
    }
    List<Account> upd = new List<Account>();
    for (Id accId : closed.keySet()) {
        Integer n = closed.get(accId);
        String rating = n == 0 ? 'Cold' : (n <= 5 ? 'Warm' : 'Hot');
        upd.add(new Account(Id = accId, Rating = rating));
    }
    update upd;
}`,f:'They check the zero case. Same code answers "flag Accounts with more than 3 open Cases" and "Hot if more than 10 Opportunities".'},
{p:'rollup',o:'Contact',e:'ai au ad un',l:2,q:'Store separate counts of Primary and Secondary Contacts on the Account.',
 c:'countByType(Trigger.new, Trigger.old)',s:['One query, not two: GROUP BY AccountId, Type__c','Seed both fields with zero','Pick the field from the type'],
 x:`public static void countByType(List<Contact> newList, List<Contact> oldList) {
    Set<Id> accIds = new Set<Id>();
    if (newList != null) for (Contact c : newList) accIds.add(c.AccountId);
    if (oldList != null) for (Contact c : oldList) accIds.add(c.AccountId);
    accIds.remove(null);
    if (accIds.isEmpty()) return;
    Map<Id, Account> upd = new Map<Id, Account>();
    for (Id i : accIds) {
        upd.put(i, new Account(Id = i, Primary_Count__c = 0, Secondary_Count__c = 0));
    }
    for (AggregateResult ar : [SELECT AccountId pid, Type__c kind, COUNT(Id) cnt FROM Contact
                               WHERE AccountId IN :accIds AND Type__c IN ('Primary', 'Secondary')
                               GROUP BY AccountId, Type__c]) {
        String fieldName = (String) ar.get('kind') == 'Primary'
            ? 'Primary_Count__c' : 'Secondary_Count__c';
        upd.get((Id) ar.get('pid')).put(fieldName, (Integer) ar.get('cnt'));
    }
    update upd.values();
}`,f:'Grouping by two columns returns one row per combination.'},
{p:'rollup',o:'Contact_Skill__c',e:'ai au ad un',l:2,q:'Show all skills of a Contact as one comma-separated text field.',
 c:'joinSkills(Trigger.new, Trigger.old)',s:['Text cannot be aggregated in SOQL','Query children in order, build Map of parent to List of names','String.join, cut to field length, one update'],
 x:`public static void joinSkills(List<Contact_Skill__c> newList, List<Contact_Skill__c> oldList) {
    Map<Id, List<String>> names = new Map<Id, List<String>>();
    if (newList != null) for (Contact_Skill__c s : newList) names.put(s.Contact__c, new List<String>());
    if (oldList != null) for (Contact_Skill__c s : oldList) names.put(s.Contact__c, new List<String>());
    names.remove(null);
    if (names.isEmpty()) return;
    for (Contact_Skill__c s : [SELECT Contact__c, Name FROM Contact_Skill__c
                               WHERE Contact__c IN :names.keySet() ORDER BY Name]) {
        names.get(s.Contact__c).add(s.Name);
    }
    List<Contact> upd = new List<Contact>();
    for (Id cid : names.keySet()) {
        upd.add(new Contact(Id = cid, Skills__c = String.join(names.get(cid), ', ').left(255)));
    }
    update upd;
}`,f:'A roll-up summary field cannot join text, so this is a fair reason for a trigger even on master-detail.'},

{p:'touch',o:'Opportunity',e:'ai au',l:1,q:'When an Opportunity is Closed Won, set the Account Type to Customer.',
 c:'markCustomer(Trigger.new, Trigger.oldMap)',s:['Child event changes the parent, so after','Transition into won','Map by AccountId, update values'],
 x:`public static void markCustomer(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    Map<Id, Account> upd = new Map<Id, Account>();
    for (Opportunity o : newList) {
        Boolean wasWon = oldMap != null && oldMap.get(o.Id).IsWon;
        if (o.IsWon && !wasWon && o.AccountId != null) {
            upd.put(o.AccountId, new Account(Id = o.AccountId,
                Type = 'Customer', Last_Won_Date__c = o.CloseDate));
        }
    }
    if (!upd.isEmpty()) update upd.values();
}`,f:'new Account(Id = ...) lets you update without a query. Same shape: Rating Hot when a new Opportunity is above 100,000.'},
{p:'touch',o:'Contact',e:'ai au',l:2,q:'When a primary Contact’s phone changes, copy it to the Account.',
 c:'pushPrimaryPhone(Trigger.new, Trigger.oldMap)',s:['After, on the child','Only primary, and only if phone, flag or Account changed','Map by parent, one update'],
 x:`public static void pushPrimaryPhone(List<Contact> newList, Map<Id, Contact> oldMap) {
    Map<Id, Account> upd = new Map<Id, Account>();
    for (Contact c : newList) {
        if (!c.Is_Primary__c || c.AccountId == null) continue;
        Contact prev = oldMap?.get(c.Id);
        if (prev == null || c.Phone != prev.Phone || !prev.Is_Primary__c
                || c.AccountId != prev.AccountId) {
            upd.put(c.AccountId, new Account(Id = c.AccountId, Phone = c.Phone));
        }
    }
    if (!upd.isEmpty()) update upd.values();
}`,f:'"The Account trigger also pushes Phone to Contacts?" Now you have a loop. See the two-way sync scenario.'},
{p:'touch',o:'Task',e:'ai au',l:2,q:'When a Task is completed, update Last Activity on its Contact.',
 c:'stampContact(Trigger.new, Trigger.oldMap)',s:['WhoId can be a Lead or a Contact, so check the type','Transition to closed','Map by ContactId, one update'],
 x:`public static void stampContact(List<Task> newList, Map<Id, Task> oldMap) {
    Map<Id, Contact> upd = new Map<Id, Contact>();
    for (Task t : newList) {
        Boolean wasClosed = oldMap != null && oldMap.get(t.Id).IsClosed;
        if (t.IsClosed && !wasClosed && t.WhoId?.getSobjectType() == Contact.SObjectType) {
            upd.put(t.WhoId, new Contact(Id = t.WhoId, Last_Completed_Task__c = Date.today()));
        }
    }
    if (!upd.isEmpty()) update upd.values();
}`,f:'getSobjectType() is safer than comparing the prefix "003". WhatId needs the same check, because it can point to many objects.'},
{p:'touch',o:'OpportunityLineItem',e:'ai au ad',l:3,q:'Reduce product stock when line items are added, and give it back when they change or are deleted.',
 c:'adjustStock(Trigger.newMap, Trigger.oldMap)',s:['After, three events','Build one delta per product: plus new, minus old','Lock products with FOR UPDATE, subtract, update','Block when stock goes below zero'],
 x:`public static void adjustStock(Map<Id, OpportunityLineItem> newMap,
                               Map<Id, OpportunityLineItem> oldMap) {
    Map<Id, Decimal> used = new Map<Id, Decimal>();
    if (newMap != null) for (OpportunityLineItem li : newMap.values()) {
        used.put(li.Product2Id, (used.get(li.Product2Id) ?? 0) + li.Quantity);
    }
    if (oldMap != null) for (OpportunityLineItem li : oldMap.values()) {
        used.put(li.Product2Id, (used.get(li.Product2Id) ?? 0) - li.Quantity);
    }
    Map<Id, Product2> prods = new Map<Id, Product2>(
        [SELECT Id, Stock__c FROM Product2 WHERE Id IN :used.keySet() FOR UPDATE]);
    Set<Id> shortIds = new Set<Id>();
    for (Product2 p : prods.values()) {
        p.Stock__c = (p.Stock__c ?? 0) - used.get(p.Id);
        if (p.Stock__c < 0) shortIds.add(p.Id);
    }
    if (newMap != null) for (OpportunityLineItem li : newMap.values()) {
        if (shortIds.contains(li.Product2Id)) li.addError('Not enough stock.');
    }
    for (Id i : shortIds) prods.remove(i);
    update prods.values();
}`,f:'Stock is a running balance, so a delta is right here and a lock is required. Deleting the whole Opportunity does not fire line item triggers, so add before delete on Opportunity.'},
{p:'touch',o:'EmailMessage',e:'ai',l:2,q:'Reopen a closed Case when the customer replies by email.',
 c:'reopenCases(Trigger.new)',s:['The reply is an EmailMessage, so the trigger goes there','Incoming = true, ParentId is the Case','Query closed Cases, set Status, update'],
 x:`public static void reopenCases(List<EmailMessage> newList) {
    Set<Id> caseIds = new Set<Id>();
    for (EmailMessage em : newList) {
        if (em.Incoming && em.ParentId?.getSobjectType() == Case.SObjectType) {
            caseIds.add(em.ParentId);
        }
    }
    if (caseIds.isEmpty()) return;
    List<Case> cases = [SELECT Id FROM Case WHERE Id IN :caseIds AND IsClosed = true];
    for (Case c : cases) c.Status = 'Reopened';
    update cases;
}`,f:'The hard part is naming the right object. Good questions to raise: out-of-office replies, and a new Case when the old one closed long ago.'},
{p:'touch',o:'ContentDocumentLink',e:'ai',l:3,q:'Tick "Has File" on a Case when someone uploads a file.',
 c:'flagCases(Trigger.new)',s:['Files link through ContentDocumentLink, not Attachment','LinkedEntityId is the record','Keep only Cases, Map, update'],
 x:`public static void flagCases(List<ContentDocumentLink> newList) {
    Map<Id, Case> upd = new Map<Id, Case>();
    for (ContentDocumentLink cdl : newList) {
        if (cdl.LinkedEntityId.getSobjectType() == Case.SObjectType) {
            upd.put(cdl.LinkedEntityId, new Case(Id = cdl.LinkedEntityId, Has_File__c = true));
        }
    }
    if (!upd.isEmpty()) update upd.values();
}`,f:'One upload also creates a link to the uploading user, so the type check is required. To block file types, use ContentVersion before insert and check PathOnClient.'},

{p:'dupe',o:'Contact',e:'bi bu',l:1,w:'Cognizant',q:'Prevent duplicate Contacts by Email.',
 c:'blockDuplicates(Trigger.new, Trigger.oldMap)',s:['Block, so before insert and update','Check inside the batch with a Map','Check the database with one query','Skip unchanged emails and the record itself'],
 x:`public static void blockDuplicates(List<Contact> newList, Map<Id, Contact> oldMap) {
    Map<String, Contact> byEmail = new Map<String, Contact>();
    for (Contact c : newList) {
        if (String.isBlank(c.Email)) continue;
        if (oldMap != null && c.Email == oldMap.get(c.Id).Email) continue;
        String key = c.Email.toLowerCase();
        if (byEmail.containsKey(key)) c.Email.addError('Duplicate email in this batch.');
        else byEmail.put(key, c);
    }
    if (byEmail.isEmpty()) return;
    for (Contact ex : [SELECT Id, Email FROM Contact WHERE Email IN :byEmail.keySet()]) {
        Contact c = byEmail.get(ex.Email.toLowerCase());
        if (c != null && c.Id != ex.Id) c.Email.addError('A Contact with this email exists.');
    }
}`,f:'Alternatives to name: Duplicate and Matching Rules, or a unique field. A trigger has a race condition between two users. A unique field does not.'},
{p:'dupe',o:'Opportunity',e:'bi bu',l:2,q:'An Account cannot have two Opportunities with the same name.',
 c:'uniqueName(Trigger.new)',s:['Uniqueness on two fields, so build a composite key','Key = AccountId + name in lower case','Batch check, then database check'],
 x:`private static String keyOf(Opportunity o) {
    return o.AccountId + '|' + o.Name.trim().toLowerCase();
}

public static void uniqueName(List<Opportunity> newList) {
    Map<String, Opportunity> byKey = new Map<String, Opportunity>();
    Set<Id> accIds = new Set<Id>();
    Set<String> names = new Set<String>();
    for (Opportunity o : newList) {
        if (o.AccountId == null || o.Name == null) continue;
        String key = keyOf(o);
        if (byKey.containsKey(key)) { o.Name.addError('Repeated in this batch.'); continue; }
        byKey.put(key, o);
        accIds.add(o.AccountId);
        names.add(o.Name.trim());
    }
    for (Opportunity ex : [SELECT Id, Name, AccountId FROM Opportunity
                           WHERE AccountId IN :accIds AND Name IN :names]) {
        Opportunity o = byKey.get(keyOf(ex));
        if (o != null && o.Id != ex.Id) o.Name.addError('This Account already has that name.');
    }
}`,f:'No-code option: a hidden text field marked Unique, filled with this key by a before-save flow. The database then enforces it, even under concurrency.'},
{p:'dupe',o:'Contact',e:'ai au un',l:3,q:'Allow only one primary Contact per Account.',
 c:'onePrimary(Trigger.new)',s:['Check in AFTER, so the count includes this batch','Collect Accounts of primary Contacts','HAVING COUNT > 1 finds the bad ones'],
 x:`public static void onePrimary(List<Contact> newList) {
    Map<Id, List<Contact>> byAcc = new Map<Id, List<Contact>>();
    for (Contact c : newList) {
        if (!c.Is_Primary__c || c.AccountId == null) continue;
        if (!byAcc.containsKey(c.AccountId)) byAcc.put(c.AccountId, new List<Contact>());
        byAcc.get(c.AccountId).add(c);
    }
    if (byAcc.isEmpty()) return;
    for (AggregateResult ar : [SELECT AccountId pid FROM Contact
                               WHERE AccountId IN :byAcc.keySet() AND Is_Primary__c = true
                               GROUP BY AccountId HAVING COUNT(Id) > 1]) {
        for (Contact c : byAcc.get((Id) ar.get('pid'))) {
            c.addError('This Account already has a primary Contact.');
        }
    }
}`,f:'Ask: "Block the new one, or untick the old one?" To untick, query other primaries with Id NOT IN :newMap.keySet() and update them to false. Those updates are not primary, so nothing loops.'},
{p:'dupe',o:'OpportunityContactRole',e:'bi',l:2,q:'Do not add the same Contact twice to an Opportunity, and add none if it is closed.',
 c:'checkRoles(Trigger.new)',s:['Block, so before insert','Composite key: OpportunityId + ContactId','Existing keys from one query, then Set.add tells you if it is new'],
 x:`public static void checkRoles(List<OpportunityContactRole> newList) {
    Set<Id> oppIds = new Set<Id>();
    for (OpportunityContactRole r : newList) oppIds.add(r.OpportunityId);
    Map<Id, Opportunity> opps = new Map<Id, Opportunity>(
        [SELECT Id, IsClosed, (SELECT ContactId FROM OpportunityContactRoles)
         FROM Opportunity WHERE Id IN :oppIds]);
    Set<String> seen = new Set<String>();
    for (Opportunity o : opps.values()) {
        for (OpportunityContactRole r : o.OpportunityContactRoles) seen.add(o.Id + '|' + r.ContactId);
    }
    for (OpportunityContactRole r : newList) {
        if (opps.get(r.OpportunityId)?.IsClosed == true) {
            r.addError('The Opportunity is closed.');
        } else if (!seen.add(r.OpportunityId + '|' + r.ContactId)) {
            r.addError('This Contact already has a role here.');
        }
    }
}`,f:'Set.add returns false when the value was already there. One Set covers both the database and the batch.'},

{p:'del',o:'Account',e:'bd',l:1,q:'Prevent deleting an Account that has Opportunities.',
 c:'blockDelete(Trigger.oldMap)',s:['Block a delete, so before delete','Only Trigger.old and oldMap exist','Aggregate children, addError on the old record'],
 x:`public static void blockDelete(Map<Id, Account> oldMap) {
    for (AggregateResult ar : [SELECT AccountId pid, COUNT(Id) cnt FROM Opportunity
                               WHERE AccountId IN :oldMap.keySet() GROUP BY AccountId]) {
        oldMap.get((Id) ar.get('pid'))
            .addError('Delete its ' + ar.get('cnt') + ' Opportunities first.');
    }
}`,f:'Validation rules do not run on delete, so a trigger is the only automatic option here besides removing the Delete permission. Same shape: Contact with Opportunity Contact Roles, or active Projects.'},
{p:'del',o:'Task',e:'bd',l:1,q:'Only System Administrators can delete Tasks.',
 c:'adminOnly(Trigger.old)',s:['Block, so before delete','Permission check once, outside the loop','addError on each old record'],
 x:`public static void adminOnly(List<Task> oldList) {
    if (FeatureManagement.checkPermission('Delete_Tasks')) return;
    for (Task t : oldList) t.addError('Only administrators can delete Tasks.');
}`,f:'If they insist on the profile: query Profile.Name by UserInfo.getProfileId() once. Then say why a custom permission is better.'},
{p:'del',o:'Customer__c',e:'bd',l:2,q:'Invoices have a lookup to Customer. Delete them when the Customer is deleted.',
 c:'cascade(Trigger.oldMap)',s:['Lookups do not cascade, so do it yourself','It must be BEFORE delete','After delete, the lookup on the children is already empty'],
 x:`public static void cascade(Map<Id, Customer__c> oldMap) {
    delete [SELECT Id FROM Invoice__c WHERE Customer__c IN :oldMap.keySet()];
}`,f:'"Why before?" This is the whole question. With "clear the value" on the lookup, after delete finds no children.'},
{p:'del',o:'Account',e:'ad un',l:2,full:1,q:'Keep a log of deleted Accounts, and mark the log when one is restored.',
 s:['Log after delete, so blocked deletes are not logged','Serialise the old record as JSON','Undelete keeps the same Id, so match the log by it'],
 x:`trigger AccountTrigger on Account (after delete, after undelete) {
    if (Trigger.isDelete) AccountHandler.logDelete(Trigger.old);
    else AccountHandler.logRestore(Trigger.newMap);
}

public without sharing class AccountHandler {
    public static void logDelete(List<Account> oldList) {
        List<Deleted_Record__c> logs = new List<Deleted_Record__c>();
        for (Account a : oldList) {
            logs.add(new Deleted_Record__c(Record_Id__c = a.Id, Name = a.Name.left(80),
                Payload__c = JSON.serialize(a), Deleted_By__c = UserInfo.getUserId()));
        }
        insert logs;
    }
    public static void logRestore(Map<Id, Account> newMap) {
        List<Deleted_Record__c> logs = [SELECT Id FROM Deleted_Record__c
            WHERE Record_Id__c IN :newMap.keySet() AND Restored__c = false];
        for (Deleted_Record__c log : logs) log.Restored__c = true;
        update logs;
    }
}`,f:'There is no before undelete event. The record is already back when your code runs.'},
{p:'del',o:'Order_Line__c',e:'ad',l:2,q:'When the last line of an Order is deleted, delete the Order.',
 c:'dropEmptyOrders(Trigger.old)',s:['Look at what remains, so after delete','Start with all parents, remove those that still have lines','Delete the rest'],
 x:`public static void dropEmptyOrders(List<Order_Line__c> oldList) {
    Set<Id> orderIds = new Set<Id>();
    for (Order_Line__c li : oldList) orderIds.add(li.Order__c);
    orderIds.remove(null);
    for (AggregateResult ar : [SELECT Order__c pid FROM Order_Line__c
                               WHERE Order__c IN :orderIds GROUP BY Order__c]) {
        orderIds.remove((Id) ar.get('pid'));
    }
    delete [SELECT Id FROM Order__c WHERE Id IN :orderIds];
}`,f:'Deleting the Order cascades to its lines, but cascade deletes do not fire triggers on the children. So there is no loop.'},
{p:'del',o:'Account',e:'ad',l:3,q:'Two Accounts are merged and the Contact count on the winner is wrong. Fix it.',
 c:'recountAfterMerge(Trigger.old)',s:['Merge moves Contacts without firing Contact triggers','The loser fires delete, with MasterRecordId set in after delete','Collect the winners and recount'],
 x:`public static void recountAfterMerge(List<Account> oldList) {
    Map<Id, Account> upd = new Map<Id, Account>();
    for (Account a : oldList) {
        if (a.MasterRecordId != null) {
            upd.put(a.MasterRecordId, new Account(Id = a.MasterRecordId, Contact_Count__c = 0));
        }
    }
    if (upd.isEmpty()) return;
    for (AggregateResult ar : [SELECT AccountId pid, COUNT(Id) cnt FROM Contact
                               WHERE AccountId IN :upd.keySet() GROUP BY AccountId]) {
        upd.get((Id) ar.get('pid')).Contact_Count__c = (Integer) ar.get('cnt');
    }
    update upd.values();
}`,f:'Order of events: delete triggers on the losers, then update triggers on the winner. MasterRecordId is empty in before delete.'},

{p:'sibling',o:'Task',e:'au',l:2,q:'Close the Opportunity when all of its Tasks are completed.',
 c:'closeWhenDone(Trigger.new, Trigger.oldMap)',s:['After update on the child','Collect Opportunities of Tasks just completed','Remove those with an open Task','Update what is left'],
 x:`public static void closeWhenDone(List<Task> newList, Map<Id, Task> oldMap) {
    Set<Id> oppIds = new Set<Id>();
    for (Task t : newList) {
        if (t.IsClosed && !oldMap.get(t.Id).IsClosed
                && t.WhatId?.getSobjectType() == Opportunity.SObjectType) {
            oppIds.add(t.WhatId);
        }
    }
    if (oppIds.isEmpty()) return;
    for (AggregateResult ar : [SELECT WhatId pid FROM Task
                               WHERE WhatId IN :oppIds AND IsClosed = false GROUP BY WhatId]) {
        oppIds.remove((Id) ar.get('pid'));
    }
    List<Opportunity> opps = [SELECT Id FROM Opportunity
                              WHERE Id IN :oppIds AND IsClosed = false];
    for (Opportunity o : opps) o.StageName = 'Closed Won';
    update opps;
}`,f:'"The last open Task is deleted instead of completed?" Add after delete. Always bring up delete before they do.'},
{p:'sibling',o:'Opportunity',e:'au',l:3,q:'When one Opportunity is won, close all other open Opportunities on that Account as Lost.',
 c:'loseOthers(Trigger.new, Trigger.oldMap)',s:['Same object, other records, so after update','Collect Accounts and winners','Query open siblings, exclude winners, update once'],
 x:`public static void loseOthers(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    Set<Id> accIds = new Set<Id>();
    Set<Id> winners = new Set<Id>();
    for (Opportunity o : newList) {
        if (o.IsWon && !oldMap.get(o.Id).IsWon && o.AccountId != null) {
            accIds.add(o.AccountId);
            winners.add(o.Id);
        }
    }
    if (accIds.isEmpty()) return;
    List<Opportunity> others = [SELECT Id FROM Opportunity
        WHERE AccountId IN :accIds AND IsClosed = false AND Id NOT IN :winners];
    for (Opportunity o : others) o.StageName = 'Closed Lost';
    if (!others.isEmpty()) update others;
}`,f:'"Does it recurse?" The trigger fires again for the lost ones, but none of them became won, so it exits. No static variable needed.'},

{p:'async',o:'Opportunity',e:'au',l:2,full:1,q:'Send the Opportunity to an external ERP when it is won.',
 s:['No synchronous callout from a trigger','Collect Ids, enqueue one Queueable that allows callouts','Query fresh data inside the job','Log failures so they can be retried'],
 x:`trigger OpportunityTrigger on Opportunity (after update) {
    Set<Id> won = new Set<Id>();
    for (Opportunity o : Trigger.new) {
        if (o.IsWon && !Trigger.oldMap.get(o.Id).IsWon) won.add(o.Id);
    }
    if (!won.isEmpty()) System.enqueueJob(new ErpSync(won));
}

public class ErpSync implements Queueable, Database.AllowsCallouts {
    private Set<Id> oppIds;
    public ErpSync(Set<Id> oppIds) { this.oppIds = oppIds; }

    public void execute(QueueableContext ctx) {
        List<Opportunity> opps = [SELECT Id, Name, Amount FROM Opportunity WHERE Id IN :oppIds];
        HttpRequest req = new HttpRequest();
        req.setEndpoint('callout:ERP/orders');       // Named Credential
        req.setMethod('POST');
        req.setHeader('Content-Type', 'application/json');
        req.setTimeout(20000);
        req.setBody(JSON.serialize(opps));
        String outcome;
        try {
            HttpResponse res = new Http().send(req);
            outcome = res.getStatusCode() < 300 ? null : 'HTTP ' + res.getStatusCode();
        } catch (CalloutException ex) {
            outcome = ex.getMessage();
        }
        if (outcome != null) insert new Integration_Log__c(Error__c = outcome,
            Payload__c = String.join(new List<Id>(oppIds), ','));
    }
}`,f:'Why Queueable over @future: it accepts complex types, returns a job Id and can be chained. Test it with Test.setMock and Test.startTest/stopTest.'},
{p:'async',o:'Opportunity',e:'au',l:2,q:'Email the owner when an Opportunity moves to Negotiation.',
 c:'notifyOwner(Trigger.new, Trigger.oldMap)',s:['After update, stage transition','One message object per record, one sendEmail call','setTargetObjectId with the User Id'],
 x:`public static void notifyOwner(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    List<Messaging.SingleEmailMessage> mails = new List<Messaging.SingleEmailMessage>();
    for (Opportunity o : newList) {
        if (o.StageName == 'Negotiation/Review'
                && oldMap.get(o.Id).StageName != 'Negotiation/Review') {
            Messaging.SingleEmailMessage m = new Messaging.SingleEmailMessage();
            m.setTargetObjectId(o.OwnerId);
            m.setSaveAsActivity(false);          // required when the target is a User
            m.setSubject('In negotiation: ' + o.Name);
            m.setPlainTextBody('The deal is now in Negotiation. Amount: ' + o.Amount);
            mails.add(m);
        }
    }
    if (!mails.isEmpty()) Messaging.sendEmail(mails, false);
}`,f:'sendEmail is limited to 10 calls per transaction, so never call it in the loop. Emails go out only if the transaction commits. Variant: email a manager when a VP-level Contact is created.'},
{p:'async',o:'Contact',e:'ai au ad un',l:3,full:1,q:'Your Contact count trigger causes UNABLE_TO_LOCK_ROW in large loads. Redesign it.',
 s:['Many children of one parent lock the same Account row','Trigger only collects parent Ids and enqueues','The job recalculates from scratch, so it is safe to retry'],
 x:`trigger ContactTrigger on Contact (after insert, after update, after delete, after undelete) {
    Set<Id> accIds = new Set<Id>();
    if (Trigger.new != null) for (Contact c : Trigger.new) accIds.add(c.AccountId);
    if (Trigger.old != null) for (Contact c : Trigger.old) accIds.add(c.AccountId);
    accIds.remove(null);
    if (!accIds.isEmpty() && Limits.getQueueableJobs() < Limits.getLimitQueueableJobs()) {
        System.enqueueJob(new RecountJob(accIds));
    }
}

public without sharing class RecountJob implements Queueable {
    private Set<Id> accIds;
    public RecountJob(Set<Id> accIds) { this.accIds = accIds; }

    public void execute(QueueableContext ctx) {
        Map<Id, Account> upd = new Map<Id, Account>();
        for (Id i : accIds) upd.put(i, new Account(Id = i, Contact_Count__c = 0));
        for (AggregateResult ar : [SELECT AccountId pid, COUNT(Id) cnt FROM Contact
                                   WHERE AccountId IN :accIds GROUP BY AccountId]) {
            upd.get((Id) ar.get('pid')).Contact_Count__c = (Integer) ar.get('cnt');
        }
        Database.update(upd.values(), false);
    }
}`,f:'Also say: sort the file by AccountId, bypass during migration and recount in a Batch afterwards. If the enqueue limit is reached, a nightly Batch should correct the count.'},

{p:'access',o:'Job__c',e:'ai au',l:3,q:'The object is Private. Share each Job with the user in the Hiring Manager field, and update it when that user changes.',
 c:'shareWithManager(Trigger.new, Trigger.oldMap)',s:['Apex managed sharing, so after insert and update','Remove old share rows with our own reason','Insert Job__Share rows for the new user'],
 x:`public static void shareWithManager(List<Job__c> newList, Map<Id, Job__c> oldMap) {
    List<Job__Share> shares = new List<Job__Share>();
    Set<Id> changed = new Set<Id>();
    for (Job__c j : newList) {
        if (oldMap != null && j.Hiring_Manager__c == oldMap.get(j.Id).Hiring_Manager__c) continue;
        changed.add(j.Id);
        if (j.Hiring_Manager__c != null) {
            shares.add(new Job__Share(ParentId = j.Id, UserOrGroupId = j.Hiring_Manager__c,
                AccessLevel = 'Edit', RowCause = Schema.Job__Share.RowCause.Hiring_Manager__c));
        }
    }
    if (oldMap != null) {
        delete [SELECT Id FROM Job__Share WHERE ParentId IN :changed
                AND RowCause = :Schema.Job__Share.RowCause.Hiring_Manager__c];
    }
    Database.insert(shares, false);
}`,f:'A custom reason survives an owner change. RowCause Manual does not. Custom reasons exist only on custom objects. The class must be without sharing.'},
{p:'access',o:'User',e:'ai au',l:2,q:'Add every active Platform license user to a Public Group.',
 c:'addToGroup(Trigger.newMap.keySet())',s:['User Id needed, so after','License sits on Profile.UserLicense, so query','Skip existing members, insert GroupMember'],
 x:`public static void addToGroup(Set<Id> userIds) {
    Id groupId = [SELECT Id FROM Group WHERE DeveloperName = 'Platform_Users'
                  AND Type = 'Regular' LIMIT 1].Id;
    Set<Id> members = new Set<Id>();
    for (GroupMember gm : [SELECT UserOrGroupId FROM GroupMember
                           WHERE GroupId = :groupId AND UserOrGroupId IN :userIds]) {
        members.add(gm.UserOrGroupId);
    }
    List<GroupMember> adds = new List<GroupMember>();
    for (User u : [SELECT Id FROM User WHERE Id IN :userIds AND IsActive = true
                   AND Profile.UserLicense.Name = 'Salesforce Platform']) {
        if (!members.contains(u.Id)) {
            adds.add(new GroupMember(GroupId = groupId, UserOrGroupId = u.Id));
        }
    }
    insert adds;
}`,f:'User and GroupMember are both setup objects, so there is no mixed DML error here.'},
{p:'access',o:'User',e:'au',l:3,full:1,q:'When a user is deactivated, give their Accounts to their manager. Your code throws MIXED_DML_OPERATION.',
 s:['User is a setup object, Account is not','One transaction cannot change both','Trigger collects Ids, a Queueable updates Accounts'],
 x:`trigger UserTrigger on User (after update) {
    Map<Id, Id> managerByUser = new Map<Id, Id>();
    for (User u : Trigger.new) {
        if (!u.IsActive && Trigger.oldMap.get(u.Id).IsActive && u.ManagerId != null) {
            managerByUser.put(u.Id, u.ManagerId);
        }
    }
    if (!managerByUser.isEmpty()) System.enqueueJob(new ReassignAccounts(managerByUser));
}

public without sharing class ReassignAccounts implements Queueable {
    private Map<Id, Id> managerByUser;
    public ReassignAccounts(Map<Id, Id> managerByUser) { this.managerByUser = managerByUser; }

    public void execute(QueueableContext ctx) {
        List<Account> accs = [SELECT Id, OwnerId FROM Account
                              WHERE OwnerId IN :managerByUser.keySet() LIMIT 5000];
        for (Account a : accs) a.OwnerId = managerByUser.get(a.OwnerId);
        update accs;
        if (accs.size() == 5000) System.enqueueJob(new ReassignAccounts(managerByUser));
    }
}`,f:'In test classes, avoid the same error by wrapping the User DML in System.runAs(). For very large owners, use Batch Apex.'},

{p:'sync',o:'Contact',e:'au',l:3,full:1,q:'Account Phone and primary Contact Phone must stay equal in both directions, without recursion.',
 s:['Two triggers call each other, so make each write conditional','Query the other side and compare values','Update only on a difference. The echo finds none and stops'],
 x:`trigger AccountTrigger on Account (after update) {
    PhoneSync.fromAccounts(Trigger.newMap, Trigger.oldMap);
}

trigger ContactTrigger on Contact (after update) {
    PhoneSync.fromContacts(Trigger.new, Trigger.oldMap);
}

public without sharing class PhoneSync {
    public static void fromAccounts(Map<Id, Account> newMap, Map<Id, Account> oldMap) {
        Set<Id> changed = new Set<Id>();
        for (Account a : newMap.values()) {
            if (a.Phone != oldMap.get(a.Id).Phone) changed.add(a.Id);
        }
        if (changed.isEmpty()) return;
        List<Contact> upd = new List<Contact>();
        for (Contact c : [SELECT Id, Phone, AccountId FROM Contact
                          WHERE AccountId IN :changed AND Is_Primary__c = true]) {
            String target = newMap.get(c.AccountId).Phone;
            if (c.Phone != target) { c.Phone = target; upd.add(c); }
        }
        if (!upd.isEmpty()) update upd;
    }
    public static void fromContacts(List<Contact> newList, Map<Id, Contact> oldMap) {
        Map<Id, String> phones = new Map<Id, String>();
        for (Contact c : newList) {
            if (c.Is_Primary__c && c.AccountId != null && c.Phone != oldMap.get(c.Id).Phone) {
                phones.put(c.AccountId, c.Phone);
            }
        }
        if (phones.isEmpty()) return;
        List<Account> upd = new List<Account>();
        for (Account a : [SELECT Id, Phone FROM Account WHERE Id IN :phones.keySet()]) {
            if (a.Phone != phones.get(a.Id)) { a.Phone = phones.get(a.Id); upd.add(a); }
        }
        if (!upd.isEmpty()) update upd;
    }
}`,f:'Walk through it aloud: Account changes, Contact updated, Contact trigger runs, Account already equal, stop. This answer beats any static variable.'},
{p:'sync',o:'Account',e:'bi bu au',l:3,full:1,q:'Every Account must show the top Account of its hierarchy, even when a middle level is moved.',
 s:['Stamp from the direct parent in before','When my own top changes, push it to my direct children in after','Each level triggers the next, one level per pass'],
 x:`trigger AccountTrigger on Account (before insert, before update, after update) {
    if (Trigger.isBefore) HierarchyHandler.stampTop(Trigger.new, Trigger.oldMap);
    else HierarchyHandler.pushTop(Trigger.newMap, Trigger.oldMap);
}

public without sharing class HierarchyHandler {
    public static void stampTop(List<Account> newList, Map<Id, Account> oldMap) {
        List<Account> work = new List<Account>();
        Set<Id> parentIds = new Set<Id>();
        for (Account a : newList) {
            if (oldMap == null || a.ParentId != oldMap.get(a.Id).ParentId) {
                work.add(a);
                if (a.ParentId != null) parentIds.add(a.ParentId);
            }
        }
        if (work.isEmpty()) return;
        Map<Id, Account> parents = new Map<Id, Account>(
            [SELECT Id, Top_Account__c FROM Account WHERE Id IN :parentIds]);
        for (Account a : work) {
            Account p = parents.get(a.ParentId);
            a.Top_Account__c = p == null ? null : (p.Top_Account__c ?? p.Id);
        }
    }
    public static void pushTop(Map<Id, Account> newMap, Map<Id, Account> oldMap) {
        Set<Id> changed = new Set<Id>();
        for (Account a : newMap.values()) {
            if (a.Top_Account__c != oldMap.get(a.Id).Top_Account__c) changed.add(a.Id);
        }
        if (changed.isEmpty()) return;
        List<Account> kids = [SELECT Id, ParentId FROM Account WHERE ParentId IN :changed];
        for (Account k : kids) {
            k.Top_Account__c = newMap.get(k.ParentId).Top_Account__c ?? k.ParentId;
        }
        if (!kids.isEmpty()) update kids;
    }
}`,f:'This is recursion on purpose, and it ends at the leaves. Trigger depth is limited to 16, so for deeper trees use a Queueable per level.'},

{p:'event',o:'Order_Event__e',e:'ai',l:3,full:1,q:'Create Orders from a platform event. Handle bad events and temporary failures.',
 s:['Event triggers have only after insert','Upsert on an external Id, because events can arrive twice','Temporary error: throw RetryableException','Permanent error: log it and move on'],
 x:`trigger OrderEventTrigger on Order_Event__e (after insert) {
    Map<String, Order__c> orders = new Map<String, Order__c>();
    for (Order_Event__e ev : Trigger.new) {
        if (ev.Order_Number__c == null) continue;
        orders.put(ev.Order_Number__c, new Order__c(
            External_Id__c = ev.Order_Number__c, Amount__c = ev.Amount__c));
    }
    List<Database.UpsertResult> results =
        Database.upsert(orders.values(), Order__c.External_Id__c, false);
    List<Integration_Log__c> logs = new List<Integration_Log__c>();
    for (Database.UpsertResult r : results) {
        if (r.isSuccess()) continue;
        Database.Error err = r.getErrors()[0];
        if (err.getStatusCode() == StatusCode.UNABLE_TO_LOCK_ROW
                && EventBus.TriggerContext.currentContext().retries < 4) {
            throw new EventBus.RetryableException('Row locked, try again');
        }
        logs.add(new Integration_Log__c(Error__c = err.getMessage()));
    }
    if (!logs.isEmpty()) insert logs;
}`,f:'It runs as the Automated Process user unless you configure another, so OwnerId needs thought. Debug logs appear under that user, not under yours. In tests, call Test.getEventBus().deliver().'},
{p:'event',o:'AccountChangeEvent',e:'ai',l:3,full:1,q:'React to Account changes after commit, in a separate transaction, only when Industry changed.',
 s:['Change Data Capture gives a ChangeEvent object','Trigger is after insert on AccountChangeEvent','ChangeEventHeader has the type, the Ids and the changed fields'],
 x:`trigger AccountChangeTrigger on AccountChangeEvent (after insert) {
    Set<Id> ids = new Set<Id>();
    for (AccountChangeEvent ev : Trigger.new) {
        EventBus.ChangeEventHeader h = ev.ChangeEventHeader;
        if (h.getChangeType() == 'UPDATE' && h.changedFields.contains('Industry')) {
            for (String recId : h.getRecordIds()) ids.add(recId);
        }
    }
    if (ids.isEmpty()) return;
    List<Task> tasks = new List<Task>();
    for (Account a : [SELECT Id, OwnerId FROM Account WHERE Id IN :ids]) {
        tasks.add(new Task(WhatId = a.Id, OwnerId = a.OwnerId, Subject = 'Review new industry'));
    }
    insert tasks;
}`,f:'One event can hold several record Ids. Fields that did not change are null, so query the record when you need them. The object must be enabled in Change Data Capture setup.'}
);
