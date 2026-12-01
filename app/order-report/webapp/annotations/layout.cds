using OrderService as srv from '../../../../srv/order-service';

annotate srv.Orders with @(
    Capabilities.SearchRestrictions.Searchable: false,
    Capabilities.DeleteRestrictions.Deletable : false,
    UI                                        : {
        SelectionFields: [
            OrderID,
            OrderDate,
            RequiredDate,
            ShippedDate,
            Region
        ],
        HeaderInfo     : {
            TypeName      : 'Order',
            TypeNamePlural: 'Orders',
            Title         : {Value: OrderID},
        },
        LineItem       : [
            {
                $Type: 'UI.DataField',
                Value: OrderID,
                Label: '{@i18n>label.OrderID}',
            },
            {
                $Type: 'UI.DataField',
                Value: CustomerID,
                Label: '{@i18n>label.CustomerID}',
            },
            {
                $Type: 'UI.DataField',
                Value: OrderDate,
                Label: '{@i18n>label.OrderDate}',
            },
            {
                $Type: 'UI.DataField',
                Value: RequiredDate,
                Label: '{@i18n>label.RequiredDate}',
            },
            {
                $Type: 'UI.DataField',
                Value: ShippedDate,
                Label: '{@i18n>label.ShippedDate}',
            },
            {
                $Type: 'UI.DataField',
                Value: Region,
                Label: '{@i18n>label.Region}',
            },
            {
                $Type: 'UI.DataField',
                Value: OrderAmount,
                Label: '{@i18n>label.OrderAmount}',
            },
        ]
    }
);

// hide unnecessary filter fields from list report
annotate srv.Orders with {
    CustomerID  @UI.HiddenFilter: true;
    Freight     @UI.HiddenFilter: true;
    OrderAmount @UI.HiddenFilter: true;
    Currency    @UI.HiddenFilter: true;
}
