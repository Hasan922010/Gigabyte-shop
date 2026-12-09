# Generated manually for SaleItem.returned_quantity

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("sales", "0007_alter_customer_phone_alter_supplier_phone_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="saleitem",
            name="returned_quantity",
            field=models.PositiveIntegerField(default=0),
        ),
    ]
